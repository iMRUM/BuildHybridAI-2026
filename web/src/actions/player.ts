// One shared Web Audio player used by the hub tab and phone nodes.
// Chrome keeps an AudioContext "suspended" until a user gesture calls resume().

export type SoundRef = { id: string; url: string };
export type PlayResult =
  | { result: "played"; durationMs: number }
  | { result: "skipped" }
  | { result: "blocked" };

export const BUILTIN_SOUNDS_URL = (name: string) => `/sounds/${name}.mp3`;

type BufferLike = { duration: number };

type SourceLike = {
  buffer: unknown;
  loop: boolean;
  onended: (() => void) | null;
  connect(dest: unknown): unknown;
  start(when?: number): void;
  stop(when?: number): void;
};

/** The subset of AudioContext the player uses. */
export type AudioCtxLike = {
  readonly state: string;
  readonly destination: unknown;
  resume(): Promise<void>;
  decodeAudioData(data: ArrayBuffer): Promise<BufferLike>;
  createBufferSource(): SourceLike;
  addEventListener(type: "statechange", listener: () => void): void;
};

type PlayerState = "on" | "blocked";

type PlayerOpts = {
  ctx?: () => AudioCtxLike;
  fetchBytes?: (url: string) => Promise<ArrayBuffer>;
  now?: () => number;
};

const defaultFetchBytes = (url: string) =>
  fetch(url).then((r) => {
    if (!r.ok) throw new Error(`fetch ${url} failed: ${r.status}`);
    return r.arrayBuffer();
  });

type Active = { source: SourceLike; timer: ReturnType<typeof setTimeout> | null };

export class SoundPlayer {
  private ctxFactory: () => AudioCtxLike;
  private fetchBytes: (url: string) => Promise<ArrayBuffer>;
  readonly now: () => number;
  private ctx: AudioCtxLike | null = null;
  private listeners = new Set<(s: PlayerState) => void>();
  private lastState: PlayerState = "blocked";
  private buffers = new Map<string, Promise<BufferLike>>();
  private active = new Map<string, Active>();

  constructor(opts: PlayerOpts = {}) {
    this.ctxFactory = opts.ctx ?? (() => new AudioContext() as unknown as AudioCtxLike);
    this.fetchBytes = opts.fetchBytes ?? defaultFetchBytes;
    this.now = opts.now ?? Date.now;
  }

  private getCtx(): AudioCtxLike {
    if (!this.ctx) {
      const ctx = this.ctxFactory();
      this.ctx = ctx;
      ctx.addEventListener("statechange", () => this.emit());
      // Before the context existed we reported "blocked"; a context born running is a change.
      this.emit();
    }
    return this.ctx;
  }

  private emit(): void {
    const s = this.state();
    if (s === this.lastState) return;
    this.lastState = s;
    this.listeners.forEach((cb) => cb(s));
  }

  async unlock(): Promise<void> {
    const ctx = this.getCtx();
    await ctx.resume();
    this.emit();
  }

  state(): PlayerState {
    // Before first use there is no context; creating one needs no gesture, but stay lazy.
    if (!this.ctx) return "blocked";
    return this.ctx.state === "running" ? "on" : "blocked";
  }

  onState(cb: (s: PlayerState) => void): () => void {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  }

  isPlaying(id: string): boolean {
    return this.active.has(id);
  }

  /** Anything playing at all: an alarm, a sound action or a spoken alert (P43: UI sounds wait for silence). */
  isBusy(): boolean {
    return this.active.size > 0;
  }

  stop(id?: string): void {
    const ids = id === undefined ? [...this.active.keys()] : [id];
    for (const k of ids) {
      const a = this.active.get(k);
      if (!a) continue;
      this.active.delete(k);
      if (a.timer) clearTimeout(a.timer);
      a.source.onended = null;
      try {
        a.source.stop();
      } catch {
        // already stopped
      }
    }
  }

  private load(id: string, bytes: () => Promise<ArrayBuffer>, ctx: AudioCtxLike): Promise<BufferLike> {
    let p = this.buffers.get(id);
    if (!p) {
      p = bytes().then((b) => ctx.decodeAudioData(b));
      p.catch(() => this.buffers.delete(id));
      this.buffers.set(id, p);
    }
    return p;
  }

  async play(s: SoundRef, opts: { loop?: boolean; maxMs?: number } = {}): Promise<PlayResult> {
    return this.start(s.id, () => this.fetchBytes(s.url), opts);
  }

  /** Plays audio bytes already in memory (spoken phrases). `id` must identify the content. */
  async playBytes(id: string, bytes: Uint8Array): Promise<PlayResult> {
    // decodeAudioData detaches its buffer, so hand it a copy.
    return this.start(id, async () => bytes.slice().buffer as ArrayBuffer, {});
  }

  private async start(
    id: string,
    bytes: () => Promise<ArrayBuffer>,
    opts: { loop?: boolean; maxMs?: number },
  ): Promise<PlayResult> {
    const s = { id };
    const ctx = this.getCtx();
    if (ctx.state !== "running") return { result: "blocked" };
    if (this.active.has(s.id)) return { result: "skipped" };

    // Reserve the id before awaiting so concurrent plays of the same id are skipped.
    const reservation: Active = { source: { stop() {} } as SourceLike, timer: null };
    this.active.set(s.id, reservation);
    let buffer: BufferLike;
    try {
      buffer = await this.load(s.id, bytes, ctx);
    } catch (e) {
      if (this.active.get(s.id) === reservation) this.active.delete(s.id);
      throw e;
    }
    if (this.active.get(s.id) !== reservation) return { result: "skipped" }; // stopped while loading

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = !!opts.loop;
    source.connect(ctx.destination);
    const entry: Active = { source, timer: null };
    source.onended = () => {
      if (entry.timer) clearTimeout(entry.timer);
      if (this.active.get(s.id) === entry) this.active.delete(s.id);
    };
    this.active.set(s.id, entry);

    let durationMs = Math.round(buffer.duration * 1000);
    if (opts.loop && opts.maxMs !== undefined) {
      durationMs = opts.maxMs;
      entry.timer = setTimeout(() => {
        if (this.active.get(s.id) === entry) this.stop(s.id);
      }, opts.maxMs);
    }
    source.start();
    return { result: "played", durationMs };
  }
}

let shared: SoundPlayer | null = null;
export function sharedPlayer(): SoundPlayer {
  if (!shared) shared = new SoundPlayer();
  return shared;
}
