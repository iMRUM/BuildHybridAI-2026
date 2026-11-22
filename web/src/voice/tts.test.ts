import { beforeEach, describe, expect, it, vi } from "vitest";

const generateContent = vi.fn();
vi.mock("firebase/ai", async (orig) => ({
  ...(await orig<typeof import("firebase/ai")>()),
  getGenerativeModel: () => ({ generateContent }),
}));

const { createFirebaseSynth, TTS_MODEL } = await import("./tts");
const { CapReachedError } = await import("../inference/router/cap");
const { costEntries, resetCost } = await import("../inference/cost/ledger");
const { createSpeechCache } = await import("./cache");

const audioReply = {
  response: {
    inlineDataParts: () => [{ inlineData: { data: btoa("\0\0\0\0") } }],
    usageMetadata: { promptTokenCount: 12, candidatesTokenCount: 75 },
  },
};

describe("createFirebaseSynth under the cloud cap (P50)", () => {
  beforeEach(() => {
    generateContent.mockReset();
    resetCost();
  });

  it("refused by the cap: rejects with CapReachedError and never calls the model", async () => {
    const synth = createFirebaseSynth({} as never, undefined, { caps: { tryCall: () => false, canCall: () => false } });
    await expect(synth("Fire in the kitchen")).rejects.toBeInstanceOf(CapReachedError);
    expect(generateContent).not.toHaveBeenCalled();
  });

  it("allowed: synthesises and records a tts entry", async () => {
    generateContent.mockResolvedValue(audioReply);
    const synth = createFirebaseSynth({} as never, undefined, { caps: { tryCall: () => true, canCall: () => true } });
    await expect(synth("Fire in the kitchen")).resolves.toBeInstanceOf(Uint8Array);
    expect(costEntries(Date.now())).toEqual([
      expect.objectContaining({ kind: "tts", model: TTS_MODEL, where: "cloud", inputTokens: 12, outputTokens: 75 }),
    ]);
  });

  it("the speech cache passes the refusal on and lets the phrase be tried again", async () => {
    const store = { get: async () => null, put: async () => {} };
    let allowed = false;
    generateContent.mockResolvedValue(audioReply);
    const synth = createFirebaseSynth({} as never, undefined, { caps: { tryCall: () => allowed, canCall: () => allowed } });
    const cache = createSpeechCache({ synth, store, log: () => {} });
    await expect(cache.get("Fire")).rejects.toBeInstanceOf(CapReachedError);
    allowed = true;
    await expect(cache.get("Fire")).resolves.toMatchObject({ bytes: expect.any(Uint8Array) });
  });
});
