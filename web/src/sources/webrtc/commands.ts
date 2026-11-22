// Request/reply command protocol over an RTCDataChannel (P11). Messages are JSON text.
// Replies carry `reply: true` on the wire so they can be told apart from commands.
export type Command = { id: string; type: string; [k: string]: unknown };
export type Reply = { id: string; type: string; [k: string]: unknown };
export type Handler = (cmd: Command) => Omit<Reply, "id"> | Promise<Omit<Reply, "id">>;
export type ChannelLike = Pick<RTCDataChannel, "send" | "readyState" | "close"> & {
  addEventListener(t: "message" | "open" | "close", f: (e: MessageEvent) => void): void;
};

/** crypto.randomUUID where it exists (secure contexts only), else a random string: a phone on an
 * http LAN origin (Chrome's insecure-origin flag) may lack it. */
export function randomId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

export const PING_HANDLER: Record<string, Handler> = {
  ping: (c) => ({ type: "pong", sentAt: c.sentAt }),
};

type Pending = { resolve: (r: Reply) => void; reject: (e: Error) => void; timer: ReturnType<typeof setTimeout> };

export class CommandChannel {
  private readonly pending = new Map<string, Pending>();
  private readonly listeners = new Set<(cmd: Command) => void>();
  private readonly handlers: Record<string, Handler>;
  private readonly timeoutMs: number;
  private readonly now: () => number;
  private readonly newId: () => string;

  constructor(
    private readonly ch: ChannelLike,
    opts: { handlers?: Record<string, Handler>; timeoutMs?: number; now?: () => number; newId?: () => string } = {},
  ) {
    this.handlers = opts.handlers ?? {};
    this.timeoutMs = opts.timeoutMs ?? 5000;
    this.now = opts.now ?? (() => Date.now());
    this.newId = opts.newId ?? randomId;
    ch.addEventListener("message", (e) => this.onMessage(e.data));
    ch.addEventListener("close", () => this.rejectAll("channel closed"));
  }

  /** `opts.timeoutMs` overrides the channel default for this one command (e.g. a 30 s voice check-in). */
  send(cmd: { type: string; [k: string]: unknown }, opts: { timeoutMs?: number } = {}): Promise<Reply> {
    if (this.ch.readyState !== "open") return Promise.reject(new Error("channel closed"));
    const timeoutMs = opts.timeoutMs ?? this.timeoutMs;
    const id = this.newId();
    return new Promise<Reply>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error("command timed out"));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      try {
        const { reply: _reply, ...rest } = cmd; // `reply` is reserved for the wire format
        this.ch.send(JSON.stringify({ ...rest, id }));
      } catch (err) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
  }

  async ping(): Promise<number> {
    const sentAt = this.now();
    const r = await this.send({ type: "ping", sentAt });
    if (r.type === "error") throw new Error(String(r.reason ?? "ping failed"));
    return this.now() - sentAt;
  }

  onCommand(cb: (cmd: Command) => void): () => void {
    this.listeners.add(cb);
    return () => void this.listeners.delete(cb);
  }

  close(): void {
    this.rejectAll("channel closed");
    this.ch.close();
  }

  private rejectAll(reason: string): void {
    for (const p of this.pending.values()) {
      clearTimeout(p.timer);
      p.reject(new Error(reason));
    }
    this.pending.clear();
  }

  private onMessage(data: unknown): void {
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(String(data));
    } catch {
      return;
    }
    if (typeof msg !== "object" || msg === null || typeof msg.id !== "string" || typeof msg.type !== "string") return;
    if (msg.reply === true) {
      const p = this.pending.get(msg.id);
      if (!p) return; // unknown or already timed out
      clearTimeout(p.timer);
      this.pending.delete(msg.id);
      const { reply: _reply, ...reply } = msg;
      p.resolve(reply as Reply);
      return;
    }
    const cmd = msg as Command;
    void this.respond(cmd);
    for (const cb of [...this.listeners]) {
      try {
        cb(cmd);
      } catch (err) {
        console.error("onCommand listener threw", err);
      }
    }
  }

  private async respond(cmd: Command): Promise<void> {
    const handler = Object.hasOwn(this.handlers, cmd.type) ? this.handlers[cmd.type] : undefined;
    let body: Omit<Reply, "id">;
    try {
      body = handler ? await handler(cmd) : { type: "error", reason: "unknown command" };
    } catch (err) {
      body = { type: "error", reason: err instanceof Error ? err.message : String(err) };
    }
    if (this.ch.readyState !== "open") return;
    try {
      this.ch.send(JSON.stringify({ ...body, id: cmd.id, reply: true }));
    } catch {
      // channel closed between handler and reply: nothing to deliver
    }
  }
}
