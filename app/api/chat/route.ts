import { NextRequest } from 'next/server';
import { query, type SDKMessage } from '@anthropic-ai/claude-agent-sdk';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300; // 5 minutes

export async function POST(req: NextRequest) {
  const encoder = new TextEncoder();
  const { message } = await req.json();

  // Create a readable stream for SSE
  const stream = new ReadableStream({
    async start(controller) {
      const sendEvent = (event: string, data: unknown) => {
        const sseMessage = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
        controller.enqueue(encoder.encode(sseMessage));
      };

      try {
        sendEvent('message_start', {
          id: Date.now().toString(),
          role: 'assistant',
          timestamp: new Date().toISOString(),
        });

        // Create the query with built-in file system tools
        const agentQuery = query({
          prompt: message,
          options: {
            cwd: process.cwd(),
            permissionMode: 'bypassPermissions', // Auto-approve tools for file system access
            model: 'claude-sonnet-4-20250514',
            maxTurns: 10,
          },
        });

        let currentAssistantMessage = '';
        let lastToolName: string | null = null;

        // Iterate over streaming messages
        for await (const msg of agentQuery) {
          const sdkMsg = msg as SDKMessage;

          // Handle different message types
          if (sdkMsg.type === 'assistant') {
            const assistantMsg = sdkMsg;
            const content = assistantMsg.message.content;

            // Process content blocks
            for (const block of content) {
              if (block.type === 'text') {
                // Send text delta
                const textContent = block.text;
                if (textContent && textContent !== currentAssistantMessage) {
                  const delta = textContent.slice(currentAssistantMessage.length);
                  if (delta) {
                    currentAssistantMessage = textContent;
                    sendEvent('content_block_delta', { delta });
                  }
                }
              } else if (block.type === 'tool_use') {
                // Tool is being used
                lastToolName = block.name;
                sendEvent('tool_use_start', {
                  name: block.name,
                  input: block.input,
                  status: 'running',
                });
              }
            }
          } else if (sdkMsg.type === 'stream_event') {
            const streamMsg = sdkMsg;
            const event = streamMsg.event;
            
            // Handle streaming events
            if (event.type === 'content_block_delta') {
              if ('delta' in event && event.delta) {
                if (event.delta.type === 'text_delta') {
                  const delta = event.delta.text;
                  currentAssistantMessage += delta;
                  sendEvent('content_block_delta', { delta });
                }
              }
            }
          } else if (sdkMsg.type === 'user' && sdkMsg.isSynthetic) {
            // Tool result received
            if (lastToolName) {
              const userMsg = sdkMsg;
              const content = userMsg.message.content;
              
              // Try to extract tool result
              let toolResult = '';
              if (typeof content === 'string') {
                toolResult = content;
              } else if (Array.isArray(content)) {
                for (const block of content) {
                  if (block.type === 'tool_result') {
                    toolResult = typeof block.content === 'string' 
                      ? block.content 
                      : JSON.stringify(block.content);
                    break;
                  }
                }
              }

              sendEvent('tool_use_result', {
                name: lastToolName,
                status: 'completed',
                result: toolResult.substring(0, 500), // Truncate for display
              });
              
              lastToolName = null;
            }
          } else if (sdkMsg.type === 'result') {
            // Final result
            const resultMsg = sdkMsg;
            
            if (resultMsg.subtype === 'success') {
              sendEvent('message_end', {
                id: Date.now().toString(),
                role: 'assistant',
                content: currentAssistantMessage || resultMsg.result,
                timestamp: new Date().toISOString(),
                usage: resultMsg.usage,
                cost: resultMsg.total_cost_usd,
              });
            } else {
              sendEvent('error', {
                error: `Task failed: ${resultMsg.subtype}`,
              });
            }
          }
        }

        controller.close();
      } catch (error) {
        console.error('Error in chat stream:', error);
        sendEvent('error', {
          error: error instanceof Error ? error.message : 'Unknown error',
        });
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
    },
  });
}

