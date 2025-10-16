# File System Chat Assistant with Streaming Input Mode

A Next.js chat application with **true streaming input mode** powered by Claude Agent SDK. Send multiple messages while the agent is processing, and they'll be queued and handled sequentially.

## Features

- 🤖 **AI-Powered File System Assistant**: Uses Claude Agent SDK with built-in file system tools
- 🌊 **True Streaming Input Mode**: Queue multiple messages while agent is responding
- 📬 **Message Queue Visualization**: See queued messages in real-time
- 🔧 **Tool Usage Display**: Watch the agent access files and directories
- 💭 **Reasoning Visualization**: View the agent's thinking process (when available)
- ⚡ **Zero Latency Queuing**: Instant message delivery using Promise-based resolvers
- 🎨 **Modern UI**: Beautiful, responsive interface with dark mode support
- 🏗️ **Serverless Compatible**: Works on Vercel, Netlify, and other platforms

## Architecture: HTTP/2 + SSE with Shared Sessions

This implementation achieves **true streaming input mode** without WebSockets:

```
Client → POST /api/chat (sessionId) → Session Manager → Message Queue
                                            ↓
                                    Async Generator
                                            ↓
                                    Claude Agent SDK
                                            ↓
                                    SSE Stream ← Client
```

### Backend Components

#### 1. Session Manager (`lib/session-manager.ts`)
- Manages active sessions and message queues in memory
- Uses Promise-based resolvers for instant message delivery (no polling!)
- Auto-cleanup of inactive sessions (30-minute timeout)

#### 2. API Route (`app/api/chat/route.ts`)
- **New Session**: Establishes SSE stream, starts async generator
- **Existing Session**: Queues message via session manager
- **Async Generator**: Pulls messages from queue and feeds to Claude Agent SDK

#### 3. Claude Agent SDK Integration
- Built-in file system tools:
  - `file_read` - Read file contents
  - `glob` - Search for files by pattern
  - `grep` - Search file contents
  - And more...
- Processes messages sequentially from the queue

### Frontend (React + TypeScript)
- **Session Management**: Generates and tracks unique session IDs
- **Queue Visualization**: Shows pending messages in UI
- **Dual Send Mode**: "Send" for new sessions, "Queue" for active sessions
- **Real-time Updates**: Streams responses via SSE as they're generated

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

### Streaming Input Mode Demo

**Try this workflow to see streaming input in action:**

1. **Send first message**: "What files are in this project?"
2. **While it's responding, type and send**: "Show me package.json"  
   → Notice it appears in the "📬 Queued Messages" panel
3. **Send another**: "Search for the word 'streaming'"  
   → Now you have 2 queued messages
4. **Watch** as the agent finishes the first response, then automatically processes each queued message in order

### Example Prompts

Try asking the agent questions like:
- "What files are in this project?"
- "Show me the package.json file"
- "Find all TypeScript files in the app directory"
- "What's in the README?"
- "Search for the word 'streaming' in this codebase"

**Pro tip**: Send multiple related questions quickly to see them queue up!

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
│   │       └── route.ts          # SSE endpoint + session handling
│   ├── page.tsx                   # Chat UI with queue visualization
│   ├── layout.tsx                 # Root layout
│   └── globals.css                # Global styles
├── lib/
│   ├── session-manager.ts         # In-memory session + queue manager
│   └── types.ts                   # TypeScript types
├── .env.local                     # Environment variables
├── README.md                      # This file
├── STREAMING_INPUT_GUIDE.md      # Detailed implementation guide
└── package.json                   # Dependencies
```

## How Streaming Input Mode Works

### 1. User sends first message
```typescript
POST /api/chat
{ message: "Hello", sessionId: "session-123" }
```
- Creates new session
- Starts SSE stream
- Begins async generator that pulls from queue

### 2. User sends second message (while first is processing)
```typescript
POST /api/chat
{ message: "What files?", sessionId: "session-123" }
```
- Adds to existing session's queue
- Returns immediately: `{ success: true, queued: true }`
- Generator automatically pulls it when ready

### 3. Async generator feeds Claude Agent SDK
```typescript
async function* generateMessagesFromQueue(sessionId) {
  while (sessionManager.isSessionActive(sessionId)) {
    const message = await sessionManager.getNextMessage(sessionId);
    yield message; // Agent processes this
  }
}

const agentQuery = query({
  prompt: generateMessagesFromQueue(sessionId),
  options: { ... }
});
```

### 4. Promise-based instant delivery (no polling!)
```typescript
// When generator asks for next message:
const message = await sessionManager.getNextMessage(sessionId);
// ↓ Blocks until message arrives

// When new message is posted:
sessionManager.addMessage(sessionId, message);
// ↓ Immediately resolves the waiting Promise
```

### 5. Frontend displays queued messages
```typescript
// Shows in UI: "📬 Queued Messages (2)"
// Updates as agent processes each one
```

**For detailed implementation, see [STREAMING_INPUT_GUIDE.md](./STREAMING_INPUT_GUIDE.md)**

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
