import { beforeEach, describe, expect, it, vi } from "vitest";

const generateContent = vi.fn();
vi.mock("firebase/ai", async (orig) => ({
  ...(await orig<typeof import("firebase/ai")>()),
  getGenerativeModel: () => ({ generateContent }),
}));

const { createFirebaseSynth, TTS_MODEL, TTS_STYLE } = await import("./tts");
const { isWav, pcmToWav } = await import("./wav");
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

describe("TTS request and reply (P95)", () => {
  const allow = { caps: { tryCall: () => true, canCall: () => true } };
  const toB64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
  const reply = (inlineData: { mimeType?: string; data: string }) => ({
    response: { inlineDataParts: () => [{ inlineData }], usageMetadata: {} },
  });

  beforeEach(() => {
    generateContent.mockReset();
    resetCost();
  });

  it("sends the phrase verbatim with the style as speechMetadata", async () => {
    generateContent.mockResolvedValue(audioReply);
    await createFirebaseSynth({} as never, undefined, allow)("Fire: kitchen");
    expect(TTS_MODEL).toBe("gemini-3.8-flash-lite-tts");
    expect(generateContent).toHaveBeenCalledWith([{ type: "text", text: "Fire: kitchen", speechMetadata: { style: TTS_STYLE } }]);
  });

  it("a WAV reply passes through unchanged", async () => {
    const wav = pcmToWav(new Uint8Array(4));
    generateContent.mockResolvedValue(reply({ mimeType: "audio/wav", data: toB64(wav) }));
    const out = await createFirebaseSynth({} as never, undefined, allow)("Fire");
    expect(Array.from(out)).toEqual(Array.from(wav));
  });

  it("WAV bytes without a mimeType are not wrapped again", async () => {
    const wav = pcmToWav(new Uint8Array(4));
    generateContent.mockResolvedValue(reply({ data: toB64(wav) }));
    const out = await createFirebaseSynth({} as never, undefined, allow)("Fire");
    expect(Array.from(out)).toEqual(Array.from(wav));
  });

  it("a raw PCM reply is wrapped", async () => {
    generateContent.mockResolvedValue(reply({ mimeType: "audio/l16", data: btoa("\0\0\0\0") }));
    const out = await createFirebaseSynth({} as never, undefined, allow)("Fire");
    expect(isWav(out)).toBe(true);
    expect(out.length).toBe(48);
  });
});
