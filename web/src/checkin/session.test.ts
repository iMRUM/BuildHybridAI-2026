import { describe, expect, it, vi } from "vitest";
import { runCheckin, type LivePort } from "./session";

type FakePort = LivePort & { call(a: Record<string, unknown>): void; stopped: number; prompts: string[] };

/** A fake Live port: `call` simulates the model calling report_checkin. */
function fakePort(opts: { startFails?: boolean } = {}): FakePort {
  let onCall: ((args: Record<string, unknown>) => void) | null = null;
  const port: FakePort = {
    stopped: 0,
    prompts: [],
    async start(cb) {
      if (opts.startFails) throw new DOMException("Permission denied", "NotAllowedError");
      onCall = cb;
    },
    async prompt(t) {
      port.prompts.push(t);
    },
    async stop() {
      port.stopped++;
    },
    call(a) {
      onCall?.(a);
    },
  };
  return port;
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe("runCheckin", () => {
  it("returns ok with what the person said, and stops the session", async () => {
    const port = fakePort();
    const p = runCheckin(port, { listenMs: 1000, capMs: 2000 });
    await flush();
    expect(port.prompts).toHaveLength(1);
    port.call({ outcome: "ok", heard: "I'm fine" });
    await expect(p).resolves.toEqual({ outcome: "ok", transcript: "I'm fine" });
    expect(port.stopped).toBe(1);
  });

  it("returns needs-help when the person asks for help", async () => {
    const port = fakePort();
    const p = runCheckin(port, { listenMs: 1000, capMs: 2000 });
    await flush();
    port.call({ outcome: "needs-help", heard: "help" });
    await expect(p).resolves.toEqual({ outcome: "needs-help", transcript: "help" });
  });

  it("returns no-answer when nothing is reported within the listen window", async () => {
    vi.useFakeTimers();
    try {
      const port = fakePort();
      let done = false;
      const p = runCheckin(port, { listenMs: 15_000, capMs: 25_000 }).finally(() => (done = true));
      await vi.advanceTimersByTimeAsync(14_999);
      expect(done).toBe(false);
      await vi.advanceTimersByTimeAsync(2);
      await expect(p).resolves.toEqual({ outcome: "no-answer", transcript: "" });
      expect(port.stopped).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("returns no-answer at the hard cap even if the prompt never finishes", async () => {
    vi.useFakeTimers();
    try {
      const port = fakePort();
      port.prompt = () => new Promise(() => {});
      const p = runCheckin(port, { listenMs: 15_000, capMs: 25_000 });
      await vi.advanceTimersByTimeAsync(25_001);
      await expect(p).resolves.toMatchObject({ outcome: "no-answer" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("falls back to no-answer with a reason when the mic or the session fails", async () => {
    const port = fakePort({ startFails: true });
    const r = await runCheckin(port, { listenMs: 1000, capMs: 2000 });
    expect(r.outcome).toBe("no-answer");
    expect(r.transcript).toBe("");
    expect(r.reason).toMatch(/Permission denied/);
    expect(port.stopped).toBe(1);
  });

  it("keeps the first report and ignores later ones", async () => {
    const port = fakePort();
    const p = runCheckin(port, { listenMs: 1000, capMs: 2000 });
    await flush();
    port.call({ outcome: "ok", heard: "fine" });
    port.call({ outcome: "needs-help", heard: "help" });
    await expect(p).resolves.toEqual({ outcome: "ok", transcript: "fine" });
    expect(port.stopped).toBe(1);
  });

  it("treats an unknown outcome as needs-help (fail safe)", async () => {
    const port = fakePort();
    const p = runCheckin(port, { listenMs: 1000, capMs: 2000 });
    await flush();
    port.call({ outcome: "maybe", heard: "uh" });
    await expect(p).resolves.toEqual({ outcome: "needs-help", transcript: "uh" });
  });

  it("collapses the transcript to one line of at most 200 chars", async () => {
    const port = fakePort();
    const p = runCheckin(port, { listenMs: 1000, capMs: 2000 });
    await flush();
    port.call({ outcome: "ok", heard: "I'm\n  fine " + "x".repeat(300) });
    const r = await p;
    expect(r.transcript).toHaveLength(200);
    expect(r.transcript.startsWith("I'm fine x")).toBe(true);
  });
});

describe("review fixes", () => {
  it("does not take ok without a real answer: an empty or echoed 'heard' is needs-help", async () => {
    for (const heard of ["", "   ", "Are you OK? Say 'I'm fine' if you don't need help.", "say i'm fine"]) {
      const port = fakePort();
      const p = runCheckin(port, { listenMs: 1000, capMs: 2000 });
      await flush();
      port.call({ outcome: "ok", heard });
      expect((await p).outcome).toBe("needs-help");
    }
  });

  it("gives the cap a reason when listening never started", async () => {
    vi.useFakeTimers();
    try {
      const port = fakePort();
      port.start = () => new Promise(() => {});
      const p = runCheckin(port, { listenMs: 15_000, capMs: 25_000 });
      await vi.advanceTimersByTimeAsync(25_001);
      expect((await p).reason).toMatch(/before listening started/);
    } finally {
      vi.useRealTimers();
    }
  });
});
