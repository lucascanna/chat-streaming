import { SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';

interface MessageQueue {
  messages: SDKUserMessage[];
  resolvers: Array<(value: SDKUserMessage) => void>;
  isActive: boolean;
  lastActivity: number;
}

class SessionManager {
  private sessions = new Map<string, MessageQueue>();
  private cleanupInterval: NodeJS.Timeout | null = null;

  constructor() {
    // Cleanup inactive sessions every 5 minutes
    this.startCleanup();
  }

  private startCleanup() {
    this.cleanupInterval = setInterval(() => {
      const now = Date.now();
      const timeout = 30 * 60 * 1000; // 30 minutes

      for (const [sessionId, queue] of this.sessions.entries()) {
        if (now - queue.lastActivity > timeout) {
          console.log(`Cleaning up inactive session: ${sessionId}`);
          queue.isActive = false;
          this.sessions.delete(sessionId);
        }
      }
    }, 5 * 60 * 1000); // Run every 5 minutes
  }

  createSession(sessionId: string): void {
    if (!this.sessions.has(sessionId)) {
      console.log(`Creating new session: ${sessionId}`);
      this.sessions.set(sessionId, {
        messages: [],
        resolvers: [],
        isActive: true,
        lastActivity: Date.now(),
      });
    }
  }

  hasSession(sessionId: string): boolean {
    return this.sessions.has(sessionId);
  }

  addMessage(sessionId: string, message: SDKUserMessage): void {
    const queue = this.sessions.get(sessionId);
    if (!queue) {
      throw new Error(`Session not found: ${sessionId}`);
    }

    queue.lastActivity = Date.now();

    // If there's a waiting resolver, resolve it immediately
    const resolver = queue.resolvers.shift();
    if (resolver) {
      console.log(`Resolving message immediately for session: ${sessionId}`);
      resolver(message);
    } else {
      // Otherwise, queue the message
      console.log(`Queueing message for session: ${sessionId}`);
      queue.messages.push(message);
    }
  }

  async getNextMessage(sessionId: string): Promise<SDKUserMessage | null> {
    const queue = this.sessions.get(sessionId);
    if (!queue || !queue.isActive) {
      return null;
    }

    queue.lastActivity = Date.now();

    // If there's a queued message, return it immediately
    const message = queue.messages.shift();
    if (message) {
      console.log(`Returning queued message for session: ${sessionId}`);
      return message;
    }

    // Otherwise, wait for a message to be added
    console.log(`Waiting for message for session: ${sessionId}`);
    return new Promise<SDKUserMessage>((resolve) => {
      queue.resolvers.push(resolve);
    });
  }

  endSession(sessionId: string): void {
    const queue = this.sessions.get(sessionId);
    if (queue) {
      console.log(`Ending session: ${sessionId}`);
      queue.isActive = false;
      // Resolve any waiting promises with null to unblock
      queue.resolvers.forEach((resolve) => resolve(null as any));
      queue.resolvers = [];
      this.sessions.delete(sessionId);
    }
  }

  isSessionActive(sessionId: string): boolean {
    const queue = this.sessions.get(sessionId);
    return queue?.isActive ?? false;
  }

  getSessionCount(): number {
    return this.sessions.size;
  }

  destroy(): void {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
    }
    // End all sessions
    for (const sessionId of this.sessions.keys()) {
      this.endSession(sessionId);
    }
  }
}

// Singleton instance
export const sessionManager = new SessionManager();

