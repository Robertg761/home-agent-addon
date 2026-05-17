import type { CodexAppServerClient } from "./codexAppServerClient.js";
import type { BridgeConfig } from "./types.js";

export type RuntimeSession = {
  id: string;
  codexThreadId?: string;
};

export type RuntimeEvents = {
  emit: (type: "assistant.delta" | "assistant.completed" | "assistant.error", payload: Record<string, unknown>) => void;
  setCodexThread: (threadId: string) => void;
};

export interface AgentRuntime {
  kind: "mock" | "codex";
  status(): Promise<Record<string, unknown>>;
  createSession(session: RuntimeSession, events: RuntimeEvents): Promise<void>;
  sendMessage(session: RuntimeSession, text: string, events: RuntimeEvents): Promise<void>;
}

export class MockAgentRuntime implements AgentRuntime {
  readonly kind = "mock";

  async status(): Promise<Record<string, unknown>> {
    return { runtime: this.kind, ready: true };
  }

  async createSession(): Promise<void> {
    return;
  }

  async sendMessage(_session: RuntimeSession, text: string, events: RuntimeEvents): Promise<void> {
    events.emit("assistant.delta", {
      text: `Prototype bridge received: ${text}`
    });
    events.emit("assistant.completed", {
      text: "Codex wiring is scaffolded. Home Assistant read/write tools are handled by the bridge policy layer."
    });
  }
}

export class CodexAgentRuntime implements AgentRuntime {
  readonly kind = "codex";

  constructor(
    private readonly client: CodexAppServerClient,
    private readonly config: BridgeConfig
  ) {}

  async status(): Promise<Record<string, unknown>> {
    try {
      await this.client.start();
      const account = await this.client.getAccount();
      return { runtime: this.kind, ready: true, account };
    } catch (error) {
      return {
        runtime: this.kind,
        ready: false,
        error: error instanceof Error ? error.message : String(error)
      };
    }
  }

  async createSession(session: RuntimeSession, events: RuntimeEvents): Promise<void> {
    await this.client.start();
    const response = (await this.client.request("thread/start", {
      model: this.config.model,
      cwd: "/data",
      approvalPolicy: "never",
      sandbox: "read-only",
      serviceName: "Home Agent",
      baseInstructions:
        "You are a private Home Assistant agent. Answer concisely and use only the bridge-provided Home Assistant tools for home state and actions. Ask for clarification before risky or ambiguous actions.",
      ephemeral: false,
      threadSource: "app"
    })) as { thread?: { id?: string } };

    const threadId = response.thread?.id;
    if (!threadId) {
      throw new Error("codex app-server did not return a thread id");
    }

    session.codexThreadId = threadId;
    events.setCodexThread(threadId);
  }

  async sendMessage(session: RuntimeSession, text: string, events: RuntimeEvents): Promise<void> {
    if (!session.codexThreadId) {
      await this.createSession(session, events);
    }

    await this.client.request("turn/start", {
      threadId: session.codexThreadId,
      input: [
        {
          type: "text",
          text,
          text_elements: []
        }
      ],
      model: this.config.model
    });

    events.emit("assistant.completed", {
      text: "Message accepted by codex app-server. Streaming notification forwarding is the next bridge milestone."
    });
  }
}
