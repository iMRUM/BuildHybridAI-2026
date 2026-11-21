// Prices for the text eval: the harness's table (read-only; P46 owns tools/harness), plus any
// text model the harness does not price. USD per 1M tokens, Gemini Developer API paid tier.
import { costUsd as harnessCostUsd, PRICES as HARNESS_PRICES, PRICES_CHECKED as HARNESS_CHECKED } from "../../harness/src/pricing";
import type { TextUsage } from "../../../web/src/inference/text/assistant";

/** Extra models: add each with its source and the date checked. */
const EXTRA: Record<string, { inPerM: number; outPerM: number }> = {};
export const EXTRA_CHECKED = "";

export const PRICES: Record<string, { inPerM: number; outPerM: number }> = { ...HARNESS_PRICES, ...EXTRA };
export const PRICES_CHECKED = EXTRA_CHECKED ? `${HARNESS_CHECKED} (extras ${EXTRA_CHECKED})` : HARNESS_CHECKED;

export function costUsd(usage: TextUsage, model: string): number {
  if (EXTRA[model]) return (usage.inputTokens * EXTRA[model].inPerM + usage.outputTokens * EXTRA[model].outPerM) / 1_000_000;
  return harnessCostUsd(usage, model);
}
