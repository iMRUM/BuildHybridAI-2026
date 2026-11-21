import { describe, expect, it, vi } from "vitest";
import type { ModelCall } from "../inference/cloud/verifier";
import { audioUnlockError, CLASSIFY_PROMPT, classifyClip, CHECKIN_MODEL, RECORD_AUDIO } from "./cloudCheckin";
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
    expect(JSON.stringify(args.schema)).toMatch(/no-answer/);
  });

  it("throws on a reply that is not JSON, so the check-in falls back to no-answer", async () => {
    const call: ModelCall = async () => ({ text: "sorry", usage: null });
    await expect(classifyClip(call, { mimeType: "audio/webm", data: "AAAA" })).rejects.toThrow();
  });
});
