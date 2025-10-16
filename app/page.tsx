'use client';

import { useState, useRef, useEffect } from 'react';
import { Message, ToolUse, StreamEvent } from '@/lib/types';

// Generate a unique session ID
function generateSessionId(): string {
  return `session-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
}

export default function ChatPage() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [sessionId, setSessionId] = useState<string>(() => generateSessionId());
  const [queuedMessages, setQueuedMessages] = useState<string[]>([]);
  const [currentStreamingMessage, setCurrentStreamingMessage] = useState<Message | null>(null);
  const [currentToolUses, setCurrentToolUses] = useState<ToolUse[]>([]);
  const [currentReasoning, setCurrentReasoning] = useState<string[]>([]);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const eventSourceRef = useRef<EventSource | null>(null);
  const hasActiveSession = useRef<boolean>(false);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, currentStreamingMessage]);

  const sendMessage = async (messageText: string) => {
    if (!messageText.trim()) return;

    // Add user message to UI
    const userMessage: Message = {
      id: Date.now().toString(),
      role: 'user',
      content: messageText,
      timestamp: new Date(),
    };

    setMessages((prev) => [...prev, userMessage]);
    setInput('');

    // Check if there's already an active session
    if (hasActiveSession.current && isStreaming) {
      // Queue the message
      console.log('Queueing message to existing session');
      setQueuedMessages((prev) => [...prev, messageText]);
      
      try {
        const response = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: messageText,
            sessionId,
          }),
        });

        const result = await response.json();
        console.log('Message queued:', result);
      } catch (error) {
        console.error('Error queueing message:', error);
      }
      
      return;
    }

    // Start a new session
    console.log('Starting new session:', sessionId);
    hasActiveSession.current = true;
    setIsStreaming(true);

    // Initialize streaming message
    const streamingMsg: Message = {
      id: (Date.now() + 1).toString(),
      role: 'assistant',
      content: '',
      timestamp: new Date(),
      toolUses: [],
      reasoning: [],
    };
    setCurrentStreamingMessage(streamingMsg);
    setCurrentToolUses([]);
    setCurrentReasoning([]);

    try {
      // Send message and establish SSE connection
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: messageText,
          sessionId,
        }),
      });

      if (!response.body) {
        throw new Error('No response body');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          if (!line.trim() || !line.startsWith('event:')) continue;

          const [eventLine, dataLine] = line.split('\n');
          const eventType = eventLine.replace('event: ', '').trim();
          const eventData = dataLine?.replace('data: ', '').trim();

          if (!eventData) continue;

          try {
            const data = JSON.parse(eventData);
            handleStreamEvent(eventType as StreamEvent['type'], data, streamingMsg);
          } catch (e) {
            console.error('Error parsing event data:', e);
          }
        }
      }
    } catch (error) {
      console.error('Error sending message:', error);
      setCurrentStreamingMessage({
        ...streamingMsg,
        content: 'Error: Failed to get response',
      });
      hasActiveSession.current = false;
      setIsStreaming(false);
    }
  };

  const handleStreamEvent = (
    eventType: string,
    data: unknown,
    streamingMsg: Message
  ) => {
    switch (eventType) {
      case 'message_start':
        // Message started
        break;

      case 'content_block_delta': {
        const delta = (data as { delta: string }).delta;
        setCurrentStreamingMessage((prev) => {
          if (!prev) return streamingMsg;
          return {
            ...prev,
            content: prev.content + delta,
          };
        });
        break;
      }

      case 'tool_use_start': {
        const toolData = data as { name: string; input?: Record<string, unknown>; status: string };
        const newTool: ToolUse = {
          name: toolData.name,
          input: toolData.input || {},
          status: 'running',
        };
        setCurrentToolUses((prev) => [...prev, newTool]);
        break;
      }

      case 'tool_use_result': {
        const toolData = data as {
          name: string;
          input?: Record<string, unknown>;
          status: 'running' | 'completed' | 'error';
          result?: string;
        };
        setCurrentToolUses((prev) => {
          const updated = [...prev];
          const toolIndex = updated.findIndex((t) => t.name === toolData.name && t.status === 'running');
          if (toolIndex !== -1) {
            updated[toolIndex] = {
              ...updated[toolIndex],
              status: toolData.status,
              result: toolData.result,
            };
          }
          return updated;
        });
        break;
      }

      case 'reasoning': {
        const reasoningData = data as { content: string };
        if (reasoningData.content) {
          setCurrentReasoning((prev) => [...prev, reasoningData.content]);
        }
        break;
      }

      case 'new_user_message': {
        // Agent is processing a queued message
        const queueData = data as { messageNumber: number };
        console.log('Processing queued message:', queueData.messageNumber);
        
        // Remove first queued message from the list
        setQueuedMessages((prev) => prev.slice(1));
        
        // Optionally reset streaming message for new response
        setCurrentStreamingMessage({
          id: (Date.now() + 1).toString(),
          role: 'assistant',
          content: '',
          timestamp: new Date(),
          toolUses: [],
          reasoning: [],
        });
        setCurrentToolUses([]);
        setCurrentReasoning([]);
        break;
      }

      case 'message_end': {
        const finalMsg = data as Message;
        setMessages((prev) => [
          ...prev,
          {
            ...streamingMsg,
            content: finalMsg.content || streamingMsg.content,
            toolUses: currentToolUses.length > 0 ? currentToolUses : undefined,
            reasoning: currentReasoning.length > 0 ? currentReasoning : undefined,
          },
        ]);
        setCurrentStreamingMessage(null);
        setCurrentToolUses([]);
        setCurrentReasoning([]);
        setIsStreaming(false);
        hasActiveSession.current = false;
        break;
      }

      case 'session_end': {
        console.log('Session ended');
        hasActiveSession.current = false;
        setIsStreaming(false);
        setQueuedMessages([]);
        // Generate new session ID for next conversation
        setSessionId(generateSessionId());
        break;
      }

      case 'error': {
        const errorData = data as { error: string };
        setCurrentStreamingMessage({
          ...streamingMsg,
          content: `Error: ${errorData.error}`,
        });
        setIsStreaming(false);
        break;
      }
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    sendMessage(input);
  };

  return (
    <div className="flex flex-col h-screen bg-gradient-to-br from-gray-50 to-gray-100 dark:from-gray-900 dark:to-gray-800">
      {/* Header */}
      <header className="bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 px-6 py-4 shadow-sm">
        <h1 className="text-2xl font-bold text-gray-800 dark:text-white">
          File System Assistant
        </h1>
        <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">
          Ask questions about your file system
        </p>
      </header>

      {/* Messages Container */}
      <div className="flex-1 overflow-y-auto px-4 py-6 space-y-4">
        {messages.map((message) => (
          <MessageBubble key={message.id} message={message} />
        ))}
        
        {currentStreamingMessage && (
          <div className="space-y-2">
            {currentReasoning.length > 0 && (
              <ReasoningDisplay reasoning={currentReasoning} />
            )}
            {currentToolUses.map((tool, idx) => (
              <ToolUsageDisplay key={`${tool.name}-${idx}`} toolUse={tool} />
            ))}
            <MessageBubble message={currentStreamingMessage} isStreaming />
          </div>
        )}
        
        <div ref={messagesEndRef} />
      </div>

      {/* Input Area */}
      <div className="bg-white dark:bg-gray-800 border-t border-gray-200 dark:border-gray-700 px-4 py-4">
        <form onSubmit={handleSubmit} className="max-w-4xl mx-auto">
          {queuedMessages.length > 0 && (
            <div className="mb-3 p-3 bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-lg">
              <p className="text-sm font-medium text-blue-800 dark:text-blue-300 mb-2">
                📬 Queued Messages ({queuedMessages.length})
              </p>
              <div className="space-y-1">
                {queuedMessages.map((msg, idx) => (
                  <p key={idx} className="text-xs text-blue-700 dark:text-blue-400 truncate">
                    {idx + 1}. {msg}
                  </p>
                ))}
              </div>
            </div>
          )}
          
          <div className="flex gap-3">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                isStreaming
                  ? 'Add another message to the queue...'
                  : 'Ask about your file system...'
              }
              disabled={false} // Always allow input
              className="flex-1 px-4 py-3 border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 dark:bg-gray-700 dark:text-white disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={!input.trim()}
              className="px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50 disabled:cursor-not-allowed transition-colors font-medium"
            >
              {isStreaming ? 'Queue' : 'Send'}
            </button>
          </div>
          
          {isStreaming && queuedMessages.length === 0 && (
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-2">
              💡 Send another message and it will be queued for processing
            </p>
          )}
          
          <div className="mt-2 flex items-center gap-4 text-xs text-gray-500 dark:text-gray-400">
            <span>Session: {sessionId.substring(0, 20)}...</span>
            {isStreaming && (
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 bg-green-500 rounded-full animate-pulse"></span>
                Active
              </span>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}

function MessageBubble({
  message,
  isStreaming = false,
}: {
  message: Message;
  isStreaming?: boolean;
}) {
  const isUser = message.role === 'user';

  return (
    <div className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
      <div
        className={`max-w-3xl px-5 py-3 rounded-2xl ${
          isUser
            ? 'bg-blue-600 text-white'
            : 'bg-white dark:bg-gray-800 text-gray-800 dark:text-white border border-gray-200 dark:border-gray-700 shadow-sm'
        }`}
      >
        <div className="flex items-center gap-2 mb-1">
          <span className="text-xs font-semibold opacity-70">
            {isUser ? 'You' : 'Assistant'}
          </span>
          {isStreaming && (
            <span className="flex items-center gap-1 text-xs opacity-60">
              <span className="animate-pulse">●</span>
              Streaming...
            </span>
          )}
        </div>
        {message.reasoning && message.reasoning.length > 0 && !isUser && (
          <ReasoningDisplay reasoning={message.reasoning} />
        )}
        {message.toolUses && message.toolUses.length > 0 && !isUser && (
          <div className="space-y-2 mb-3">
            {message.toolUses.map((tool, idx) => (
              <div key={idx} className="text-xs opacity-75 flex items-center gap-2">
                <span className="text-green-600 dark:text-green-400">✓</span>
                Used tool: <span className="font-mono">{tool.name}</span>
              </div>
            ))}
          </div>
        )}
        <p className="whitespace-pre-wrap break-words leading-relaxed">
          {message.content || <span className="opacity-50">Thinking...</span>}
        </p>
      </div>
    </div>
  );
}

function ReasoningDisplay({ reasoning }: { reasoning: string[] }) {
  const [isExpanded, setIsExpanded] = useState(false);

  return (
    <div className="flex justify-start">
      <div className="max-w-3xl px-4 py-2 rounded-lg bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800">
        <button
          onClick={() => setIsExpanded(!isExpanded)}
          className="flex items-center gap-2 text-sm font-medium text-amber-800 dark:text-amber-300 hover:text-amber-900 dark:hover:text-amber-200"
        >
          <span>{isExpanded ? '▼' : '▶'}</span>
          <span>💭 Thinking ({reasoning.length})</span>
        </button>
        {isExpanded && (
          <div className="mt-2 space-y-2">
            {reasoning.map((thought, idx) => (
              <div
                key={idx}
                className="text-xs text-amber-700 dark:text-amber-400 pl-4 border-l-2 border-amber-300 dark:border-amber-700"
              >
                <p className="whitespace-pre-wrap">{thought}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function ToolUsageDisplay({ toolUse }: { toolUse: ToolUse }) {
  const statusColors = {
    pending: 'bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-400',
    running: 'bg-blue-100 dark:bg-blue-900 text-blue-700 dark:text-blue-300',
    completed:
      'bg-green-100 dark:bg-green-900 text-green-700 dark:text-green-300',
    error: 'bg-red-100 dark:bg-red-900 text-red-700 dark:text-red-300',
  };

  return (
    <div className="flex justify-start">
      <div className="max-w-3xl px-4 py-2 rounded-lg bg-purple-50 dark:bg-purple-900/20 border border-purple-200 dark:border-purple-800">
        <div className="flex items-center gap-2">
          <span
            className={`text-xs px-2 py-1 rounded-full font-medium ${statusColors[toolUse.status]}`}
          >
            {toolUse.status === 'running' && '⚙️ '}
            {toolUse.status === 'completed' && '✓ '}
            {toolUse.status === 'error' && '✗ '}
            {toolUse.status}
          </span>
          <span className="text-sm font-mono text-purple-800 dark:text-purple-300">
            {toolUse.name}
          </span>
        </div>
        {Object.keys(toolUse.input).length > 0 && (
          <pre className="mt-2 text-xs text-purple-700 dark:text-purple-400 overflow-x-auto">
            {JSON.stringify(toolUse.input, null, 2)}
          </pre>
        )}
        {toolUse.result && (
          <div className="mt-2 text-xs text-purple-600 dark:text-purple-400 max-h-32 overflow-y-auto">
            <span className="font-semibold">Result:</span>
            <pre className="mt-1 whitespace-pre-wrap">{toolUse.result}</pre>
          </div>
        )}
      </div>
    </div>
  );
}
