export type MessageRole = 'user' | 'assistant' | 'tool' | 'system';

export interface Message {
  id: string;
  role: MessageRole;
  content: string;
  timestamp: Date;
  toolUses?: ToolUse[];
  reasoning?: string[];
}

export interface ToolUse {
  name: string;
  input: Record<string, unknown>;
  status: 'pending' | 'running' | 'completed' | 'error';
  result?: string;
}

export type StreamEvent = 
  | { type: 'message_start'; message: Partial<Message> }
  | { type: 'content_block_delta'; delta: string }
  | { type: 'tool_use_start'; toolUse: ToolUse }
  | { type: 'tool_use_result'; toolUse: ToolUse }
  | { type: 'reasoning'; content: string }
  | { type: 'message_end'; message: Message }
  | { type: 'error'; error: string };

