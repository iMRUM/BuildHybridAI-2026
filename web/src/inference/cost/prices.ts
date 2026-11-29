// Gemini Developer API paid tier, Standard, USD per 1M tokens. Shared by the app's cost ledger
// (P50) and the harness (tools/harness/src/pricing.ts).
// Source: https://aistudio.google.com/docs/pricing (checked 2026-11-18; unchanged on 2026-11-21, P46).
// Audio input is billed at the same rate as text, image and video.
// gemini-3.8-flash is at its promotional price until 2026-12-31 (then $1.50 / $7.50).
import type { Usage } from "../cloud/types";

export const PRICES_CHECKED = "2026-11-21";
export const PRICES: Record<string, { inPerM: number; outPerM: number }> = {
  "gemini-3.5-flash-lite": { inPerM: 0.3, outPerM: 2.5 },
  "gemini-3.8-flash": { inPerM: 0.75, outPerM: 3.75 },
  // P50, 2026-11-22: text in, audio out (25 audio tokens per second). Read from a summary of the
  // pricing page, not its table text: check before quoting it as exact.
  // Retired 2026-11-17 (P95); kept so ledger entries stored in a browser still price.
  "gemini-3.1-flash-tts-preview": { inPerM: 1.0, outPerM: 20.0 },
  // P95, 2026-11-29: aistudio.google.com/docs/models/gemini-3.8-flash-lite-tts, Standard, text in,
  // audio out (25 audio tokens per second). Through 2026-12-31; $1.00 / $12.00 from 2027-01-01.
  "gemini-3.8-flash-lite-tts": { inPerM: 0.5, outPerM: 6.0 },
};

/** Price of one call; null for a model with no price. */
export function priceOrNull(usage: Usage, model: string): number | null {
  const p = PRICES[model];
  if (!p) return null;
  return (usage.inputTokens * p.inPerM + usage.outputTokens * p.outPerM) / 1_000_000;
}

export function costUsd(usage: Usage, model: string): number {
  const usd = priceOrNull(usage, model);
  if (usd === null) throw new Error(`No price for model "${model}"; add it to web/src/inference/cost/prices.ts`);
  return usd;
}
