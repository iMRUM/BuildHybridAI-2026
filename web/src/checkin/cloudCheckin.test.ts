import { describe, expect, it, vi } from "vitest";
import type { ModelCall } from "../inference/cloud/verifier";
import { audioUnlockError, CLASSIFY_PROMPT, classifyClip, CHECKIN_MODEL, RECORD_AUDIO, recordReply } from "./cloudCheckin";
import { CHECKIN_QUESTION } from "./session";

describe("audioUnlockError", () => {
  it("refuses when the page has had no user gesture (the device could not speak)", () => {
    expect(audioUnlockError({ userActivation: { hasBeenActive: false } })).toMatch(/audio not unlocked/);
    expect(audioUnlockError({ userActivation: { hasBeenActive: true } })).toBeNull();
    expect(audioUnlockError({})).toBeNull(); // browsers without the API: try anyway
  });
});

describe("RECORD_AUDIO", () => {
  it("records the raw mic with gain: no echo cancellation or noise suppression, which erased a reply in the live test", () => {
    expect(RECORD_AUDIO).toEqual({ echoCancellation: false, noiseSuppression: false, autoGainControl: true });
  });
});

describe("classifyClip", () => {
  it("sends the clip with the question in the prompt and a JSON schema, and parses the reply", async () => {
    const call = vi.fn<ModelCall>(async () => ({ text: '{"outcome":"ok","heard":"I am fine"}', usage: null }));
    const r = await classifyClip(call, { mimeType: "audio/webm;codecs=opus", data: "AAAA" });
    expect(r).toEqual({ outcome: "ok", heard: "I am fine" });
    const args = call.mock.calls[0][0];
    expect(args.model).toBe(CHECKIN_MODEL);
    expect(args.prompt).toBe(CLASSIFY_PROMPT);
    expect(CLASSIFY_PROMPT).toContain(CHECKIN_QUESTION);
    expect(args.parts).toEqual([{ inlineData: { mimeType: "audio/webm", data: "AAAA" } }]);
    expect(JSON.stringify(args.schema)).toMatch(/no-answer/);  });

  it("prompt: ok only for an English reply from a person in the room; other languages need help; TV or radio is no answer (P49 eval)", () => {
    expect(CLASSIFY_PROMPT).toMatch(/ok" only if a person in the room clearly answers, in English,/);
    expect(CLASSIFY_PROMPT).toMatch(/answers in a language other than English/);
    expect(CLASSIFY_PROMPT).toMatch(/a voice from a TV, radio or other device/);
    expect(CLASSIFY_PROMPT).toMatch(/in the language they said it/);
    expect(CLASSIFY_PROMPT).toMatch(/Never guess words in silence or noise/);
  });

  it("passes a model override, defaulting to CHECKIN_MODEL", async () => {
    const call = vi.fn<ModelCall>(async () => ({ text: '{"outcome":"ok","heard":"fine"}', usage: null }));
    await classifyClip(call, { mimeType: "audio/webm", data: "AAAA" }, "gemini-3.8-flash");
    expect(call.mock.calls[0][0].model).toBe("gemini-3.8-flash");
  });

  it("throws on a reply that is not JSON, so the check-in falls back to no-answer", async () => {
    const call: ModelCall = async () => ({ text: "sorry", usage: null });
    await expect(classifyClip(call, { mimeType: "audio/webm", data: "AAAA" })).rejects.toThrow();
  });
});

describe("recordReply", () => {
  type FakeTrack = { stop: ReturnType<typeof vi.fn>; clone: () => FakeTrack; cloned?: FakeTrack };
  const clip = (data: string) => ({ mimeType: "audio/webm;codecs=opus", data });
  const track = (): FakeTrack => {
    const c: FakeTrack = { stop: vi.fn(), clone: () => c };
    return { stop: vi.fn(), clone: () => c, cloned: c };
  };
  const cloneOf = (t: FakeTrack) => t.cloned!;
  const stream = (t: FakeTrack) => ({ getTracks: () => [t] }) as unknown as MediaStream;
  const wrap = (t: MediaStreamTrack) => stream(t as unknown as FakeTrack);
  const live = (t: FakeTrack) => () => t as unknown as MediaStreamTrack;
  const first = (s: MediaStream) => s.getTracks()[0] as unknown as FakeTrack;

  it("uses the raw mic when it records something, recording both at once and closing both", async () => {
    const raw = track();
    const mic = track();
    const recordStream = vi.fn(async (s: MediaStream) => (first(s) === raw ? clip("RAW") : clip("LIVE")));
    const r = await recordReply(10, { openRaw: async () => stream(raw), liveAudio: live(mic), recordStream, wrap });
    expect(r).toEqual(clip("RAW"));
    expect(recordStream).toHaveBeenCalledTimes(2); // in parallel, so the reply is never missed
    expect(raw.stop).toHaveBeenCalled();
    expect(cloneOf(mic).stop).toHaveBeenCalled();
    expect(mic.stop).not.toHaveBeenCalled(); // the node keeps streaming its mic to the hub
  });

  it("falls back to the live mic when a second capture records nothing (Galaxy A7, Chrome 101, 2026-11-21)", async () => {
    const raw = track();
    const r = await recordReply(10, {
      openRaw: async () => stream(raw),
      liveAudio: live(track()),
      recordStream: async (s) => (first(s) === raw ? null : clip("LIVE")),
      wrap,
    });
    expect(r).toEqual(clip("LIVE"));
  });

  it("falls back to the live mic when the raw capture fails to open", async () => {
    const r = await recordReply(10, {
      openRaw: async () => {
        throw new Error("NotReadableError");
      },
      liveAudio: live(track()),
      recordStream: async () => clip("LIVE"),
      wrap,
    });
    expect(r).toEqual(clip("LIVE"));
  });

  it("records only the raw mic when there is no live track (the hub), and rethrows its failure", async () => {
    const recordStream = vi.fn(async () => clip("RAW"));
    expect(await recordReply(10, { openRaw: async () => stream(track()), liveAudio: () => null, recordStream })).toEqual(clip("RAW"));
    expect(recordStream).toHaveBeenCalledTimes(1);
    await expect(
      recordReply(10, {
        openRaw: async () => {
          throw new Error("NotAllowedError");
        },
        recordStream,
      }),
    ).rejects.toThrow("NotAllowedError");
  });

  it("returns null when neither capture records anything", async () => {
    const r = await recordReply(10, {
      openRaw: async () => stream(track()),
      liveAudio: live(track()),
      recordStream: async () => null,
      wrap,
    });
    expect(r).toBeNull();
  });
});
