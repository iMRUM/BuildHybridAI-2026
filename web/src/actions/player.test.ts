import { describe, it, expect, vi, afterEach } from "vitest";
import { SoundPlayer, BUILTIN_SOUNDS_URL, type AudioCtxLike } from "./player";

class FakeSource {
  buffer: unknown = null;
  loop = false;
  started = false;
  stopped = false;
  onended: (() => void) | null = null;
  connect = vi.fn();
  start = vi.fn(() => {
    this.started = true;
  });
  stop = vi.fn(() => {
    this.stopped = true;
    this.onended?.();
  });
  end() {
    this.onended?.();
  }
}

function fakeCtx(initial: "suspended" | "running" = "suspended", duration = 2) {
  const listeners: Array<() => void> = [];
  const sources: FakeSource[] = [];
  const ctx = {
    state: initial as string,
    destination: {},
    resume: vi.fn(async () => {
      ctx.state = "running";
      listeners.forEach((l) => l());
    }),
    decodeAudioData: vi.fn(async (_b: ArrayBuffer) => ({ duration })),
    createBufferSource: vi.fn(() => {
      const s = new FakeSource();
      sources.push(s);
      return s;
    }),
    addEventListener: vi.fn((_t: string, l: () => void) => {
      listeners.push(l);
    }),
  };
  return { ctx: ctx as unknown as AudioCtxLike, sources };
}

function make(initial: "suspended" | "running" = "suspended", duration = 2) {
  const f = fakeCtx(initial, duration);
  const fetchBytes = vi.fn(async (_url: string) => new ArrayBuffer(8));
  const player = new SoundPlayer({ ctx: () => f.ctx, fetchBytes });
  return { ...f, fetchBytes, player };
}

const bark = { id: "bark", url: BUILTIN_SOUNDS_URL("bark") };
const clap = { id: "clap", url: BUILTIN_SOUNDS_URL("clap") };

afterEach(() => vi.useRealTimers());

describe("SoundPlayer", () => {
  it("builds builtin urls", () => {
    expect(BUILTIN_SOUNDS_URL("bark")).toBe("/sounds/bark.mp3");
  });

  it("state is blocked while the context is suspended, on after unlock", async () => {
    const { player } = make();
    const seen: string[] = [];
    player.onState((s) => seen.push(s));
    expect(player.state()).toBe("blocked");
    await player.unlock();
    expect(player.state()).toBe("on");
    expect(seen).toEqual(["on"]);
  });

  it("a context created already running reports on to listeners", async () => {
    const { player } = make("running");
    const seen: string[] = [];
    player.onState((s) => seen.push(s));
    await player.play(bark);
    expect(player.state()).toBe("on");
    expect(seen).toEqual(["on"]);
  });

  it("play returns blocked when suspended and plays nothing", async () => {
    const { player, sources } = make();
    expect(await player.play(bark)).toEqual({ result: "blocked" });
    expect(sources).toHaveLength(0);
  });

  it("play returns played with the buffer duration in ms", async () => {
    const { player, sources } = make("running", 1.5);
    expect(await player.play(bark)).toEqual({ result: "played", durationMs: 1500 });
    expect(sources[0].started).toBe(true);
    expect(player.isPlaying("bark")).toBe(true);
  });

  it("a second play of the same id while playing returns skipped; a different id plays", async () => {
    const { player } = make("running");
    await player.play(bark);
    expect(await player.play(bark)).toEqual({ result: "skipped" });
    expect((await player.play(clap)).result).toBe("played");
  });

  it("after the source ends the same id plays again", async () => {
    const { player, sources } = make("running");
    await player.play(bark);
    sources[0].end();
    expect(player.isPlaying("bark")).toBe(false);
    expect((await player.play(bark)).result).toBe("played");
  });

  it("loop with maxMs stops by itself after maxMs and reports durationMs = maxMs", async () => {
    vi.useFakeTimers();
    const { player, sources } = make("running", 1);
    const r = await player.play(bark, { loop: true, maxMs: 5000 });
    expect(r).toEqual({ result: "played", durationMs: 5000 });
    expect(sources[0].loop).toBe(true);
    vi.advanceTimersByTime(4999);
    expect(sources[0].stopped).toBe(false);
    vi.advanceTimersByTime(2);
    expect(sources[0].stopped).toBe(true);
    expect(player.isPlaying("bark")).toBe(false);
  });

  it("stop(id) stops that sound; stop() stops all", async () => {
    const { player, sources } = make("running");
    await player.play(bark);
    await player.play(clap);
    player.stop("bark");
    expect(sources[0].stopped).toBe(true);
    expect(sources[1].stopped).toBe(false);
    expect(player.isPlaying("bark")).toBe(false);
    player.stop();
    expect(sources[1].stopped).toBe(true);
    expect(player.isPlaying("clap")).toBe(false);
  });

  it("decoded buffers are cached per id", async () => {
    const { player, sources, fetchBytes } = make("running");
    await player.play(bark);
    sources[0].end();
    await player.play(bark);
    expect(fetchBytes).toHaveBeenCalledTimes(1);
  });
});

describe("SoundPlayer.playBytes", () => {
  it("decodes the bytes and reports the duration", async () => {
    const { player, ctx, sources, fetchBytes } = make("running", 1.5);
    const r = await player.playBytes("speak:k1", new Uint8Array([1, 2, 3]));
    expect(r).toEqual({ result: "played", durationMs: 1500 });
    expect(fetchBytes).not.toHaveBeenCalled();
    const arg = vi.mocked(ctx.decodeAudioData).mock.calls[0][0];
    expect([...new Uint8Array(arg)]).toEqual([1, 2, 3]);
    expect(sources[0].started).toBe(true);
    expect(player.isPlaying("speak:k1")).toBe(true);
  });

  it("is blocked while the context is suspended", async () => {
    const { player } = make("suspended");
    expect(await player.playBytes("speak:k1", new Uint8Array([1]))).toEqual({ result: "blocked" });
  });

  it("skips a second concurrent play of the same id", async () => {
    const { player } = make("running");
    const [a, b] = await Promise.all([
      player.playBytes("speak:k1", new Uint8Array([1])),
      player.playBytes("speak:k1", new Uint8Array([1])),
    ]);
    expect(a.result).toBe("played");
    expect(b).toEqual({ result: "skipped" });
  });

  it("a decode error rejects and frees the id", async () => {
    const { player, ctx } = make("running");
    vi.mocked(ctx.decodeAudioData).mockRejectedValueOnce(new Error("bad audio"));
    await expect(player.playBytes("speak:k1", new Uint8Array([9]))).rejects.toThrow("bad audio");
    expect(player.isPlaying("speak:k1")).toBe(false);
    expect((await player.playBytes("speak:k1", new Uint8Array([1]))).result).toBe("played");
  });
});

describe("isBusy (P43)", () => {
  it("is true while anything plays, false once it ends", async () => {
    const { player, sources } = make("running");
    expect(player.isBusy()).toBe(false);
    await player.play(bark);
    expect(player.isBusy()).toBe(true);
    sources[0].end();
    expect(player.isBusy()).toBe(false);
  });
});

