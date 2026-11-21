// Gemini Developer API paid tier, Standard, USD per 1M tokens.
// Source: https://aistudio.google.com/docs/pricing (checked 2026-11-18; unchanged on 2026-11-21, P46).
// Audio input is billed at the same rate as text, image and video.
// gemini-3.8-flash is at its promotional price until 2026-12-31 (then $1.50 / $7.50).
import type { Usage } from "../../../web/src/inference/cloud/types";

export const PRICES_CHECKED = "2026-11-21";
export const PRICES: Record<string, { inPerM: number; outPerM: number }> = {
  "gemini-3.5-flash-lite": { inPerM: 0.3, outPerM: 2.5 },
  "gemini-3.8-flash": { inPerM: 0.75, outPerM: 3.75 },
};

export function costUsd(usage: Usage, model: string): number {
  const p = PRICES[model];
  if (!p) throw new Error(`No price for model "${model}"; add it to tools/harness/src/pricing.ts`);
  return (usage.inputTokens * p.inPerM + usage.outputTokens * p.outPerM) / 1_000_000;
}

/** Conservative per-call estimate; recalibrated from real usage after the first live call. */
export const ESTIMATE = { perFrame: 1300, perAudioSec: 32, prompt: 600, output: 300 };

export function estimateCall(kind: "visual" | "audio", frames: number, audioSec: number): Usage {
  const media = kind === "visual" ? frames * ESTIMATE.perFrame : Math.ceil(audioSec) * ESTIMATE.perAudioSec;
  return { inputTokens: ESTIMATE.prompt + media, outputTokens: ESTIMATE.output };
}
