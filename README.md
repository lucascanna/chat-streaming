# File System Chat Assistant

A Next.js chat application with streaming AI responses powered by Claude Agent SDK. The agent can explore and answer questions about your file system in real-time.

## Features

- 🤖 **AI-Powered File System Assistant**: Uses Claude Agent SDK with built-in file system tools
- 🌊 **Real-time Streaming**: Server-Sent Events (SSE) for instant response updates
- 🔧 **Tool Usage Display**: See what files and directories the agent is accessing
- 💭 **Reasoning Visualization**: View the agent's thinking process (when available)
- 🚀 **Streaming Input Mode**: Send new messages while previous responses are still streaming
- 🎨 **Modern UI**: Beautiful, responsive interface with dark mode support

## Architecture

### Backend (SSE + REST API)
- **API Route**: `/app/api/chat/route.ts` - Handles chat requests with SSE streaming
- **Claude Agent SDK**: Uses built-in tools for file system operations:
  - `file_read` - Read file contents
  - `glob` - Search for files by pattern
  - `grep` - Search file contents
  - `list_directory` - List directory contents
  - `file_write` - Write files (disabled by permission mode)
  - And more...

### Frontend (React + TypeScript)
- **Main UI**: `/app/page.tsx` - Chat interface with message display
- **Real-time Updates**: Streams responses via SSE as they're generated
- **Tool Visualization**: Shows active tool usage with status indicators
- **Non-blocking Input**: Can send new messages while agent is responding

## Prerequisites

- Node.js 18+
- Anthropic API key

## Setup

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Set up environment variables**:
   Create a `.env.local` file in the root directory:
   ```
   ANTHROPIC_API_KEY=your_api_key_here
   ```

3. **Run the development server**:
   ```bash
   npm run dev
   ```

4. **Open the app**:
   Navigate to [http://localhost:3000](http://localhost:3000)

## Usage

### Example Prompts

Try asking the agent questions like:
- "What files are in this project?"
- "Show me the package.json file"
- "Find all TypeScript files in the app directory"
- "What's in the README?"
- "Search for the word 'streaming' in this codebase"

### Features in Action

#### Tool Usage
When the agent uses a tool, you'll see:
- **Tool name** (e.g., `file_read`, `grep`)
- **Input parameters** (e.g., which file is being read)
- **Status indicators**: Running ⚙️, Completed ✓, Error ✗
- **Result preview** (truncated for readability)

#### Reasoning/Thinking
Click the expandable "💭 Thinking" section to see the agent's thought process.

#### Streaming Responses
Text appears word-by-word as the agent generates it, providing immediate feedback.

## Project Structure

```
chat-streaming/
├── app/
│   ├── api/
│   │   └── chat/
│   │       └── route.ts          # SSE streaming endpoint
│   ├── page.tsx                   # Main chat UI
│   ├── layout.tsx                 # Root layout
│   └── globals.css                # Global styles
├── lib/
│   └── types.ts                   # TypeScript types
├── .env.local                     # Environment variables
└── package.json                   # Dependencies
```

## How It Works

### 1. User sends a message
```typescript
fetch('/api/chat', {
  method: 'POST',
  body: JSON.stringify({ message: "What files are here?" })
})
```

### 2. Backend creates Claude Agent query
```typescript
const agentQuery = query({
  prompt: message,
  options: {
    cwd: process.cwd(),
    permissionMode: 'bypassPermissions',
    model: 'claude-sonnet-4-20250514',
  },
});
```

### 3. Stream events to frontend via SSE
```typescript
for await (const msg of agentQuery) {
  // Process different message types:
  // - assistant: Full assistant messages with tool usage
  // - stream_event: Incremental text updates
  // - result: Final result with usage stats
  sendEvent('content_block_delta', { delta });
}
```

### 4. Frontend displays updates in real-time
```typescript
// Handle SSE events
if (event.type === 'content_block_delta') {
  setCurrentMessage(prev => prev + event.delta);
}
```

## Configuration

### Permission Mode
By default, the agent runs in `bypassPermissions` mode for read-only access. To modify:

```typescript
// In app/api/chat/route.ts
options: {
  permissionMode: 'default', // Prompt for permissions
  // or
  permissionMode: 'bypassPermissions', // Auto-approve (read-only)
}
```

### Model Selection
To change the Claude model:

```typescript
options: {
  model: 'claude-sonnet-4-20250514', // Current
  // or
  model: 'claude-opus-4-20250514', // More powerful
}
```

### Max Turns
Limit the number of back-and-forth turns:

```typescript
options: {
  maxTurns: 10, // Default
}
```

## Security Considerations

⚠️ **Important**: This app gives Claude read access to your file system within the working directory.

- Files are accessed with the permissions of the Node.js process
- `permissionMode: 'bypassPermissions'` auto-approves read operations
- No write operations are performed (read-only)
- Consider restricting access in production environments

## Troubleshooting

### "Cannot find module '@anthropic-ai/claude-agent-sdk'"
Run: `npm install @anthropic-ai/claude-agent-sdk`

### Streaming not working
- Check that the API route is using `export const dynamic = 'force-dynamic'`
- Ensure SSE headers are set correctly
- Verify the response body reader is processing correctly

### Tool usage not displaying
- Check console for SSE parsing errors
- Verify tool events are being sent from the backend
- Ensure state updates are propagating correctly

## Technologies

- **Next.js 15** - React framework with App Router
- **Claude Agent SDK** - Anthropic's agent framework
- **TypeScript** - Type safety
- **Tailwind CSS** - Styling
- **Server-Sent Events** - Real-time streaming

## Future Enhancements

- [ ] Conversation history persistence
- [ ] Multiple concurrent streams
- [ ] File upload support
- [ ] Custom tool definitions
- [ ] Export conversation transcripts
- [ ] WebSocket support for true bidirectional communication

## License

MIT

## Learn More

- [Claude Agent SDK Documentation](https://docs.claude.com/en/api/agent-sdk/overview)
- [Next.js Documentation](https://nextjs.org/docs)
- [Anthropic API](https://docs.anthropic.com/)
