import { describe, expect, it, vi } from "vitest";
import type { LiveSource } from "../../sources/types";
import { CLIP_KEEP_MS, CLIP_MS, createClipRecorder, type RecorderLike } from "./clipRecorder";

class FakeRecorder implements RecorderLike {
  state = "inactive";
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: ((e: unknown) => void) | null = null;
  start = vi.fn(() => {
    this.state = "recording";
  });
  stop = vi.fn(() => {
    if (this.state === "inactive") return;
    this.state = "inactive";
    this.ondataavailable?.({ data: new Blob(["a"]) });
    this.ondataavailable?.({ data: new Blob(["b"]) });
    this.onstop?.();
  });
}

function setup(opts: { video?: boolean; throws?: boolean } = {}) {
  let now = 100_000;
  const timers: { fn: () => void; at: number; id: number }[] = [];
  let tid = 0;
  const recorders: FakeRecorder[] = [];
  const stream = { getVideoTracks: () => (opts.video === false ? [] : [{}]) } as unknown as MediaStream;
  const source = { id: "cam1", start: vi.fn(async () => stream) } as unknown as LiveSource;
  const createRecorder = vi.fn(() => {
    if (opts.throws) throw new Error("NotSupportedError");
    const r = new FakeRecorder();
    recorders.push(r);
    return r;
  });
  const rec = createClipRecorder({
    createRecorder,
    now: () => now,
    setTimer: ((fn: () => void, ms: number) => {
      timers.push({ fn, at: now + ms, id: ++tid });
      return tid;
    }) as unknown as typeof setTimeout,
    clearTimer: ((id: number) => {
      const i = timers.findIndex((t) => t.id === id);
      if (i >= 0) timers.splice(i, 1);
    }) as unknown as typeof clearTimeout,
  });
  const flush = async () => {
    for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0));
  };
  const advance = async (ms: number) => {
    now += ms;
    for (const t of timers.filter((t) => t.at <= now).sort((a, b) => a.at - b.at)) {
      timers.splice(timers.indexOf(t), 1);
      t.fn();
    }
    await flush();
  };
  return { rec, source, createRecorder, recorders, flush, advance, getNow: () => now };
}

describe("createClipRecorder", () => {
  it("records CLIP_MS of video and hands it to the first claim", async () => {
    const t = setup();
    t.rec.start(t.source, t.getNow());
    await t.flush();
    expect(t.recorders[0].start).toHaveBeenCalled();
    await t.advance(CLIP_MS);
    expect(t.recorders[0].stop).toHaveBeenCalled();
    const blob = await t.rec.claim("cam1");
    expect(blob).toBeInstanceOf(Blob);
    expect(blob!.type).toBe("video/webm");
    expect(await blob!.text()).toBe("ab");
  });

  it("a claim before the recording ends waits for it", async () => {
    const t = setup();
    t.rec.start(t.source, t.getNow());
    await t.flush();
    const p = t.rec.claim("cam1");
    await t.advance(CLIP_MS);
    expect(await (await p)!.text()).toBe("ab");
  });

  it("hands each recording out once", async () => {
    const t = setup();
    t.rec.start(t.source, t.getNow());
    await t.flush();
    await t.advance(CLIP_MS);
    expect(await t.rec.claim("cam1")).not.toBeNull();
    expect(await t.rec.claim("cam1")).toBeNull();
  });

  it("reuses an unclaimed recording only while it is still running", async () => {
    const t = setup();
    t.rec.start(t.source, t.getNow());
    await t.flush();
    await t.advance(2_000);
    t.rec.start(t.source, t.getNow());
    await t.flush();
    expect(t.createRecorder).toHaveBeenCalledTimes(1);
    await t.advance(CLIP_MS);
    t.rec.start(t.source, t.getNow());
    await t.flush();
    expect(t.createRecorder).toHaveBeenCalledTimes(2);
    await t.advance(CLIP_MS);
    // The claim gets the newer recording, not the one that ended before this trigger.
    expect(await t.rec.claim("cam1")).not.toBeNull();
    expect(t.recorders[1].stop).toHaveBeenCalled();
  });

  it("starts a new recording after a claim", async () => {
    const t = setup();
    t.rec.start(t.source, t.getNow());
    await t.flush();
    await t.advance(CLIP_MS);
    await t.rec.claim("cam1");
    t.rec.start(t.source, t.getNow());
    await t.flush();
    expect(t.createRecorder).toHaveBeenCalledTimes(2);
  });

  it("forgets an unclaimed recording after CLIP_KEEP_MS", async () => {
    const t = setup();
    t.rec.start(t.source, t.getNow());
    await t.advance(CLIP_KEEP_MS);
    expect(await t.rec.claim("cam1")).toBeNull();
  });

  it("resolves null for a source without video, creating no recorder", async () => {
    const t = setup({ video: false });
    t.rec.start(t.source, t.getNow());
    await t.flush();
    expect(t.createRecorder).not.toHaveBeenCalled();
    expect(await t.rec.claim("cam1")).toBeNull();
  });

  it("resolves null when the recorder cannot be created", async () => {
    const t = setup({ throws: true });
    expect(() => t.rec.start(t.source, t.getNow())).not.toThrow();
    await t.flush();
    expect(await t.rec.claim("cam1")).toBeNull();
  });

  it("resolves null when the recorder errors", async () => {
    const t = setup();
    t.rec.start(t.source, t.getNow());
    await t.flush();
    const p = t.rec.claim("cam1");
    t.recorders[0].onerror?.(new Error("boom"));
    expect(await p).toBeNull();
  });

  it("stop() stops live recorders", async () => {
    const t = setup();
    t.rec.start(t.source, t.getNow());
    await t.flush();
    t.rec.stop();
    expect(t.recorders[0].stop).toHaveBeenCalled();
    expect(await t.rec.claim("cam1")).toBeNull();
  });
});
