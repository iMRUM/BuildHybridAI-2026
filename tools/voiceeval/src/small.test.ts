import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { callsAllowed } from "./guard";
import { PRICES, usageCostUsd } from "./pricing";
import { repoPath } from "./repoPath";
import { wordAccuracy } from "./wer";

describe("usageCostUsd", () => {
  it("charges audio prompt tokens at the audio rate and the rest at the text rate", () => {
    const p = PRICES["gemini-3.5-flash-lite"];
    const usd = usageCostUsd(
      {
        promptTokenCount: 1200,
        candidatesTokenCount: 30,
        thoughtsTokenCount: 20,
        promptTokensDetails: [{ modality: "AUDIO", tokenCount: 1000 }, { modality: "TEXT", tokenCount: 200 }],
      },
      "gemini-3.5-flash-lite",
    );
    expect(usd).toBeCloseTo((1000 * p.audioInPerM + 200 * p.textInPerM + 50 * p.outPerM) / 1e6, 12);
  });

  it("throws for a model with no price", () => {
    expect(() => usageCostUsd({ promptTokenCount: 1 }, "gemini-9")).toThrow(/No price/);
  });
});

describe("callsAllowed", () => {
  it("allows the quota project until 23:59 PT on Sun 2026-11-22 (Mon 00:00 PT), and never the main project", () => {
    expect(callsAllowed("quota", new Date("2026-11-23T07:58:00Z")).ok).toBe(true);
    expect(callsAllowed("quota", new Date("2026-11-23T08:00:00Z")).ok).toBe(false);
    expect(callsAllowed("main", new Date("2026-11-22T00:00:00Z")).ok).toBe(false);
  });
});

describe("repoPath", () => {
  const root = "/r";
  it("allows only tools/voiceeval/cases and results", () => {
    expect(repoPath(root, "tools/voiceeval/cases/audio/c01.webm")).toBe(resolve(root, "tools/voiceeval/cases/audio/c01.webm"));
    expect(repoPath(root, "tools/voiceeval/results/x.md")).toBe(resolve(root, "tools/voiceeval/results/x.md"));
    expect(repoPath(root, "tools/voiceeval/cases/../../../web/x")).toBeNull();
    expect(repoPath(root, "/etc/passwd")).toBeNull();
    expect(repoPath(root, "web/src/a.ts")).toBeNull();
    expect(repoPath(root, "tools/voiceeval/cases")).toBeNull();
  });
});

describe("wordAccuracy", () => {
  it("compares words, ignoring case and punctuation", () => {
    expect(wordAccuracy("Smoke near the stove", "smoke near the stove.")).toBe(1);
    expect(wordAccuracy("a b c d", "a x c d")).toBe(0.75);
    expect(wordAccuracy("a b", "")).toBe(0);
    expect(wordAccuracy("a", "a b c d")).toBe(0);
  });
});
