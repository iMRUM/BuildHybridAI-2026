import { describe, expect, it } from "vitest";
import { phrasesPerVoice, pickVoice, PHRASES, VOICES, voiceJobs, voiceRows } from "./voices";

const row = (voice: string, clarity: number, usdPerPhrase = 0.001, seconds = 3) => ({ voice, clarity, usdPerPhrase, seconds });

describe("pickVoice", () => {
  it("keeps Kore unless another voice is at least 3 points clearer", () => {
    expect(pickVoice([row("Kore", 0.9), row("Puck", 0.92)]).voice).toBe("Kore");
    expect(pickVoice([row("Kore", 0.88), row("Puck", 0.92)]).voice).toBe("Puck");
  });

  it("within 2 points of the clearest, prefers the cheaper voice", () => {
    expect(pickVoice([row("Puck", 0.95, 0.002), row("Charon", 0.94, 0.001), row("Kore", 0.8)]).voice).toBe("Charon");
  });

  it("at equal price, prefers the shorter voice", () => {
    expect(pickVoice([row("Puck", 0.95, 0.001, 3), row("Charon", 0.95, 0.001, 2.5), row("Kore", 0.8)]).voice).toBe("Charon");
  });
});

describe("voiceRows", () => {
  it("averages each voice's noisy clarity, cost and length over its phrases", () => {
    const rows = voiceRows([
      { voice: "Kore", phrase: "a", clean: 1, noisy: 0.8, usd: 0.002, seconds: 2 },
      { voice: "Kore", phrase: "b", clean: 1, noisy: 1, usd: 0.004, seconds: 4 },
    ]);
    expect(rows).toEqual([{ voice: "Kore", clarity: 0.9, clean: 1, usdPerPhrase: 0.003, seconds: 3 }]);
  });
});

describe("candidates", () => {
  it("compares Kore against 3-5 other voices on at least 6 real phrases", () => {
    expect(VOICES[0]).toBe("Kore");
    expect(VOICES.length).toBeGreaterThanOrEqual(4);
    expect(VOICES.length).toBeLessThanOrEqual(6);
    expect(PHRASES.length).toBeGreaterThanOrEqual(6);
    expect(PHRASES).toContain("Off the counter!");
  });
});

describe("phrasesPerVoice (P109)", () => {
  it("counts the phrases the run actually uses", () => {
    expect(phrasesPerVoice(voiceJobs(new URLSearchParams("phrases=2")))).toBe(2);
    expect(phrasesPerVoice(voiceJobs(new URLSearchParams("phrases=99")))).toBe(PHRASES.length);
    expect(phrasesPerVoice(voiceJobs(new URLSearchParams("")))).toBe(PHRASES.length);
  });
});
