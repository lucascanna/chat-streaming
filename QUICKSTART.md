# Quick Start Guide

## Get Started in 3 Steps

### 1. Verify Dependencies
```bash
npm install
```

### 2. Set Up Environment
Your `.env.local` file already contains the API key:
```
ANTHROPIC_API_KEY=sk-ant-api03-...
```

### 3. Run the App
```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

## Try These Prompts

**Explore the project:**
```
What files are in this project?
```

**Read a file:**
```
Show me the package.json file
```

**Search for files:**
```
Find all .tsx files in the app directory
```

**Search content:**
```
Search for the word "streaming" in this codebase
```

**Complex query:**
```
What dependencies do we use and what do they do?
```

## What You'll See

### 1. Tool Usage Indicators
When Claude uses a tool, you'll see purple boxes showing:
- Tool name (e.g., `file_read`)
- Input parameters
- Status (running → completed)
- Result preview

### 2. Streaming Responses
Text appears word-by-word as Claude generates it.

### 3. Thinking Process
Click "💭 Thinking" to see Claude's reasoning (when available).

### 4. Send While Streaming
You can type and send a new message even while the previous response is still streaming!

## Architecture

```
User Message → POST /api/chat → Claude Agent SDK
                                      ↓
                          File System Tools (read-only)
                                      ↓
                          SSE Stream ← Frontend
```

## Key Features

✅ **Real-time Streaming** - See responses as they're generated  
✅ **File System Access** - Claude can explore your project  
✅ **Tool Visibility** - Watch what Claude is doing  
✅ **Non-blocking** - Send messages while streaming  
✅ **Beautiful UI** - Modern, responsive design  

## Troubleshooting

**Port 3000 already in use?**
```bash
npm run dev -- -p 3001
```

**Can't see messages?**
- Check browser console for errors
- Verify API key is set correctly
- Ensure you're on Node.js 18+

**Streaming stops?**
- Check terminal for server errors
- Restart the dev server
- Clear browser cache

## Next Steps

- Read the full [README.md](./README.md) for architecture details
- Explore [app/api/chat/route.ts](./app/api/chat/route.ts) to see the backend
- Check out [app/page.tsx](./app/page.tsx) for the UI implementation
- Learn about [Claude Agent SDK](https://docs.claude.com/en/api/agent-sdk/overview)

## Need Help?

- Check the [README.md](./README.md) for detailed information
- Review the [Claude Agent SDK docs](https://docs.claude.com/en/api/agent-sdk/overview)
- Look at the code comments in `/app/api/chat/route.ts`

Happy coding! 🚀

