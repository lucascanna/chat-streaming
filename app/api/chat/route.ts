import { NextRequest } from 'next/server';
import { query, type SDKMessage, type SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';
import { sessionManager } from '@/lib/session-manager';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300; // 5 minutes

// Async generator that pulls messages from the session queue
async function* generateMessagesFromQueue(sessionId: string) {
  console.log(`Starting message generator for session: ${sessionId}`);
  
  while (sessionManager.isSessionActive(sessionId)) {
    const message = await sessionManager.getNextMessage(sessionId);
    
    if (!message) {
      console.log(`Session ended or no more messages: ${sessionId}`);
      break;
    }

    console.log(`Yielding message for session: ${sessionId}`);
    yield message;
  }
  
  console.log(`Message generator ended for session: ${sessionId}`);
}

export async function POST(req: NextRequest) {
  const encoder = new TextEncoder();
  const body = await req.json();
  const { message, sessionId } = body;

  if (!sessionId) {
    return Response.json({ error: 'sessionId is required' }, { status: 400 });
  }

  if (!message) {
    return Response.json({ error: 'message is required' }, { status: 400 });
  }

  // Check if this is an existing session
  const isExistingSession = sessionManager.hasSession(sessionId);

  if (isExistingSession) {
    // Add message to existing session queue
    console.log(`Adding message to existing session: ${sessionId}`);
    
    const userMessage: SDKUserMessage = {
      type: 'user' as const,
      session_id: sessionId,
      message: {
        role: 'user' as const,
        content: message,
      },
      parent_tool_use_id: null,
    };

    sessionManager.addMessage(sessionId, userMessage);

    return Response.json({ 
      success: true, 
      queued: true,
      message: 'Message added to queue'
    });
  }

  // New session - create it and start SSE stream
  console.log(`Starting new session: ${sessionId}`);
  sessionManager.createSession(sessionId);

  // Add the initial message
  const initialMessage: SDKUserMessage = {
    type: 'user' as const,
    session_id: sessionId,
    message: {
      role: 'user' as const,
      content: message,
    },
    parent_tool_use_id: null,
  };

  sessionManager.addMessage(sessionId, initialMessage);

  // Create a readable stream for SSE
  const stream = new ReadableStream({
    async start(controller) {
      const sendEvent = (event: string, data: unknown) => {
        const sseMessage = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
        controller.enqueue(encoder.encode(sseMessage));
      };

      try {
        sendEvent('session_start', {
          sessionId,
          timestamp: new Date().toISOString(),
        });

        sendEvent('message_start', {
          id: Date.now().toString(),
          role: 'assistant',
          timestamp: new Date().toISOString(),
        });

        // Create the query with streaming input from the queue
        const agentQuery = query({
          prompt: generateMessagesFromQueue(sessionId),
          options: {
            cwd: process.cwd(),
            permissionMode: 'bypassPermissions',
            model: 'claude-sonnet-4-20250514',
            maxTurns: 20, // Allow more turns for queued messages
          },
        });

        let currentAssistantMessage = '';
        let lastToolName: string | null = null;
        let messageCount = 0;

        // Iterate over streaming messages
        for await (const msg of agentQuery) {
          const sdkMsg = msg as SDKMessage;

          // Handle different message types
          if (sdkMsg.type === 'assistant') {
            messageCount++;
            const assistantMsg = sdkMsg;
            const content = assistantMsg.message.content;

            // Send user message indicator when agent starts responding to a new user message
            if (messageCount > 1) {
              sendEvent('new_user_message', {
                messageNumber: messageCount,
                timestamp: new Date().toISOString(),
              });
            }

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
                    toolResult =
                      typeof block.content === 'string'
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
                messageCount,
              });
            } else {
              sendEvent('error', {
                error: `Task failed: ${resultMsg.subtype}`,
              });
            }
          }
        }

        // Clean up session
        sessionManager.endSession(sessionId);
        
        sendEvent('session_end', {
          sessionId,
          timestamp: new Date().toISOString(),
        });

        controller.close();
      } catch (error) {
        console.error('Error in chat stream:', error);
        sendEvent('error', {
          error: error instanceof Error ? error.message : 'Unknown error',
        });
        
        // Clean up session on error
        sessionManager.endSession(sessionId);
        controller.close();
      }
    },
    cancel() {
      // Handle client disconnect
      console.log(`Client disconnected from session: ${sessionId}`);
      sessionManager.endSession(sessionId);
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'X-Session-Id': sessionId,
    },
  });
}

// Optional: Health check endpoint
export async function GET() {
  return Response.json({
    status: 'ok',
    activeSessions: sessionManager.getSessionCount(),
  });
}
