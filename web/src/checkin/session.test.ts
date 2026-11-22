import { describe, expect, it, vi } from "vitest";
import { CHECKIN_QUESTION, runCheckin, toOutcome, type CheckinIO, type Clip } from "./session";

describe("toOutcome", () => {
  it("keeps ok only for a real answer and turns anything unclear into needs-help", () => {
    expect(toOutcome("ok", "I'm fine")).toBe("ok");
    expect(toOutcome("ok", "")).toBe("needs-help");
    expect(toOutcome("ok", "are you ok")).toBe("needs-help");
    expect(toOutcome("no-answer", "x")).toBe("no-answer");
    expect(toOutcome("weird", "x")).toBe("needs-help");
  });
});

const CLIP: Clip = { mimeType: "audio/webm", data: "AAAA" };

/** A fake device: speaks instantly, records `clip`, and the cloud answers `reply`. */
function fakeIO(over: Partial<CheckinIO> & { reply?: Record<string, unknown> } = {}) {
  const calls: string[] = [];
  const io: CheckinIO = {
    speak: async (t) => {
      calls.push(`speak:${t}`);
    },
    record: async (ms) => {
      calls.push(`record:${ms}`);
      return CLIP;
    },
    classify: async (c) => {
      calls.push(`classify:${c.data}`);
      return over.reply ?? { outcome: "ok", heard: "I'm fine" };
    },
    ...over,
  };
  return { io, calls };
}

const opts = { listenMs: 10_000, capMs: 35_000 };

describe("runCheckin (record + classify)", () => {
  it("speaks the question, then records, then classifies the clip: ok", async () => {
    const { io, calls } = fakeIO();
    await expect(runCheckin(io, opts)).resolves.toEqual({ outcome: "ok", transcript: "I'm fine" });
    expect(calls).toEqual([`speak:${CHECKIN_QUESTION}`, "record:10000", "classify:AAAA"]);
  });

  it("returns needs-help when the person asks for help", async () => {
    const { io } = fakeIO({ reply: { outcome: "needs-help", heard: "help me" } });
    await expect(runCheckin(io, opts)).resolves.toEqual({ outcome: "needs-help", transcript: "help me" });
  });

  it("returns no-answer when the cloud hears no reply", async () => {
    const { io } = fakeIO({ reply: { outcome: "no-answer", heard: "" } });
    await expect(runCheckin(io, opts)).resolves.toEqual({ outcome: "no-answer", transcript: "" });
  });

  it("returns no-answer without a cloud call when nothing was recorded", async () => {
    const classify = vi.fn();
    const { io } = fakeIO({ record: async () => null, classify });
    await expect(runCheckin(io, opts)).resolves.toMatchObject({ outcome: "no-answer", transcript: "" });
    expect(classify).not.toHaveBeenCalled();
  });

  it("falls back to no-answer with a reason when speaking, the mic or the cloud fails", async () => {
    for (const io of [
      fakeIO({ speak: async () => Promise.reject(new Error("audio not unlocked")) }).io,
      fakeIO({ record: async () => Promise.reject(new DOMException("Permission denied", "NotAllowedError")) }).io,
      fakeIO({ classify: async () => Promise.reject(new Error("quota exceeded")) }).io,
    ]) {
      const r = await runCheckin(io, opts);
      expect(r.outcome).toBe("no-answer");
      expect(r.reason).toMatch(/audio not unlocked|Permission denied|quota exceeded/);
    }
  });

  it("returns no-answer with a reason at the hard cap", async () => {
    vi.useFakeTimers();
    try {
      const { io } = fakeIO({ classify: () => new Promise(() => {}) });
      const p = runCheckin(io, opts);
      await vi.advanceTimersByTimeAsync(35_001);
      expect(await p).toMatchObject({ outcome: "no-answer", reason: expect.stringMatching(/cap/) });
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not take ok without a real answer: an empty or echoed reply is needs-help", async () => {
    for (const heard of ["", "   ", "Are you OK? Say 'I'm fine' if you don't need help.", "say i'm fine"]) {
      const { io } = fakeIO({ reply: { outcome: "ok", heard } });
      expect((await runCheckin(io, opts)).outcome).toBe("needs-help");
    }
  });

  it("treats an unknown outcome as needs-help (fail safe)", async () => {
    const { io } = fakeIO({ reply: { outcome: "maybe", heard: "uh" } });
    await expect(runCheckin(io, opts)).resolves.toEqual({ outcome: "needs-help", transcript: "uh" });
  });

  it("collapses the transcript to one line of at most 200 chars", async () => {
    const { io } = fakeIO({ reply: { outcome: "ok", heard: "I'm\n  fine " + "x".repeat(300) } });
    const r = await runCheckin(io, opts);
    expect(r.transcript).toHaveLength(200);
    expect(r.transcript.startsWith("I'm fine x")).toBe(true);
  });
});
