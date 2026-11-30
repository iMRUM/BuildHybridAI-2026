// P98: voiceeval TTS on gemini-3.8-flash-lite-tts (request shape, WAV replies, price, billed opt-in).
import { describe, expect, it } from "vitest";
import { isWav, pcmToWav } from "../../../web/src/voice/wav";
import { asWav, ttsParts } from "./cloud";
import { callsAllowed } from "./guard";
import { PRICES, usageCostUsd } from "./pricing";
import { PHRASES, VOICES, voiceJobs } from "./voices";

describe("ttsParts", () => {
  it("drops a style's trailing colon, as clipgen does (P109)", () => {
    expect(ttsParts("Hola", "Say calmly, in Spanish:")[0].speechMetadata.style).toBe("Say calmly, in Spanish");
    expect(ttsParts("Hi", "Say calmly :  ")[0].speechMetadata.style).toBe("Say calmly");
    expect(ttsParts("Hi", "clear and firm")[0].speechMetadata.style).toBe("clear and firm");
  });

  it("sends the text verbatim with the style in speechMetadata", () => {
    expect(ttsParts("Fire in the kitchen", "clear and firm")).toEqual([
      { type: "text", text: "Fire in the kitchen", speechMetadata: { style: "clear and firm" } },
    ]);
  });
});

describe("asWav", () => {
  it("returns a WAV reply as it is", () => {
    const wav = pcmToWav(new Uint8Array([1, 2, 3, 4]));
    expect(asWav(wav)).toBe(wav);
  });

  it("wraps raw PCM in one WAV header", () => {
    const pcm = new Uint8Array(480).fill(7);
    const out = asWav(pcm);
    expect(isWav(out)).toBe(true);
    expect(out.length).toBe(pcm.length + 44);
  });
});

describe("pricing", () => {
  it("prices gemini-3.8-flash-lite-tts at $0.50 in / $6.00 out per 1M", () => {
    expect(usageCostUsd({ promptTokenCount: 1e6, candidatesTokenCount: 1e6 }, "gemini-3.8-flash-lite-tts")).toBeCloseTo(6.5, 9);
  });

  it("no longer prices the retired 3.1 TTS preview", () => {
    expect(PRICES).not.toHaveProperty("gemini-3.1-flash-tts-preview");
  });
});

describe("callsAllowed", () => {
  const now = new Date("2026-11-30T12:00:00Z");

  it("refuses the main project without the billed opt-in, naming it", () => {
    const g = callsAllowed("main", now);
    expect(g.ok).toBe(false);
    expect(g.why).toContain("?billed=1");
  });

  it("allows the main project with the billed opt-in", () => {
    expect(callsAllowed("main", now, true).ok).toBe(true);
  });

  it("keeps the quota project's end date, opt-in or not", () => {
    expect(callsAllowed("quota", new Date("2026-11-23T08:00:00Z"), true).ok).toBe(false);
    expect(callsAllowed("quota", new Date("2026-11-22T12:00:00Z")).ok).toBe(true);
  });

  it("refuses an unknown env even with the opt-in", () => {
    expect(callsAllowed("other", now, true).ok).toBe(false);
  });
});

describe("voiceJobs", () => {
  it("runs every voice on every phrase by default", () => {
    expect(voiceJobs(new URLSearchParams(""))).toHaveLength(VOICES.length * PHRASES.length);
  });

  it("limits to the named voices and the first N phrases", () => {
    expect(voiceJobs(new URLSearchParams("voices=Kore&phrases=1"))).toEqual([{ voice: "Kore", phrase: PHRASES[0] }]);
  });
});
