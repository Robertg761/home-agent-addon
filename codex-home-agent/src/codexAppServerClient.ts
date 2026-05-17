import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { EventEmitter } from "node:events";
import { createInterface } from "node:readline";

type JsonRpcMessage = {
  id?: string;
  method?: string;
  params?: unknown;
  result?: unknown;
  error?: { message?: string; code?: number; data?: unknown };
};

type PendingRequest = {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
};

export class CodexAppServerClient extends EventEmitter {
  private child: ChildProcessWithoutNullStreams | null = null;
  private nextRequestId = 1;
  private readonly pending = new Map<string, PendingRequest>();

  constructor(
    private readonly options: {
      command: string;
      codexHome: string;
    }
  ) {
    super();
  }

  get running(): boolean {
    return this.child !== null && !this.child.killed;
  }

  async start(): Promise<void> {
    if (this.child) {
      return;
    }

    this.child = spawn(this.options.command, ["app-server", "--listen", "stdio://"], {
      env: {
        ...process.env,
        CODEX_HOME: this.options.codexHome
      },
      stdio: ["pipe", "pipe", "pipe"]
    });

    const stdout = createInterface({ input: this.child.stdout });
    stdout.on("line", (line) => this.handleLine(line));
    this.child.stderr.on("data", (chunk) => this.emit("stderr", String(chunk)));
    this.child.on("exit", (code, signal) => {
      this.emit("exit", { code, signal });
      this.child = null;
      for (const request of this.pending.values()) {
        request.reject(new Error("codex app-server exited"));
      }
      this.pending.clear();
    });

    await this.request("initialize", {
      clientInfo: {
        name: "home-assistant-mobile-agent",
        title: "Home Agent",
        version: "0.1.0"
      },
      capabilities: {
        experimentalApi: true
      }
    });
    this.notify("initialized");
  }

  async request<T = unknown>(method: string, params: unknown): Promise<T> {
    await this.ensureStarted();
    const id = String(this.nextRequestId++);
    const child = this.child;

    if (!child) {
      throw new Error("codex app-server is not running");
    }

    const payload = JSON.stringify({ id, method, params });
    child.stdin.write(`${payload}\n`);

    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, {
        resolve: (value) => resolve(value as T),
        reject
      });
    });
  }

  notify(method: string, params?: unknown): void {
    if (!this.child) {
      return;
    }
    this.child.stdin.write(`${JSON.stringify({ method, params })}\n`);
  }

  async getAccount(): Promise<unknown> {
    return this.request("account/read", { refreshToken: false });
  }

  async startDeviceCodeLogin(): Promise<unknown> {
    return this.request("account/login/start", { type: "chatgptDeviceCode" });
  }

  stop(): void {
    this.child?.kill();
    this.child = null;
  }

  private async ensureStarted(): Promise<void> {
    if (!this.child) {
      await this.start();
    }
  }

  private handleLine(line: string): void {
    const trimmed = line.trim();
    if (!trimmed) {
      return;
    }

    let message: JsonRpcMessage;
    try {
      message = JSON.parse(trimmed) as JsonRpcMessage;
    } catch {
      this.emit("log", trimmed);
      return;
    }

    if (message.id && (message.result !== undefined || message.error)) {
      const pending = this.pending.get(message.id);
      if (!pending) {
        return;
      }
      this.pending.delete(message.id);
      if (message.error) {
        pending.reject(new Error(message.error.message ?? "codex app-server request failed"));
      } else {
        pending.resolve(message.result);
      }
      return;
    }

    if (message.id && message.method) {
      this.handleServerRequest(message);
      return;
    }

    if (message.method) {
      this.emit("notification", message);
    }
  }

  private handleServerRequest(message: JsonRpcMessage): void {
    if (!message.id) {
      return;
    }

    // Until the HA tools are registered with Codex, fail closed on server-initiated requests.
    const response = {
      id: message.id,
      error: {
        code: -32601,
        message: `Bridge has no handler for ${message.method ?? "unknown request"} yet`
      }
    };
    this.child?.stdin.write(`${JSON.stringify(response)}\n`);
  }
}
