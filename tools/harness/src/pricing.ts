// Prices live with the app's cost ledger (P50), so the harness and the app agree.
import type { Usage } from "../../../web/src/inference/cloud/types";

export { costUsd, PRICES, PRICES_CHECKED } from "../../../web/src/inference/cost/prices";

/** Conservative per-call estimate; recalibrated from real usage after the first live call. */
export const ESTIMATE = { perFrame: 1300, perAudioSec: 32, prompt: 600, output: 300 };

export function estimateCall(kind: "visual" | "audio", frames: number, audioSec: number): Usage {
  const media = kind === "visual" ? frames * ESTIMATE.perFrame : Math.ceil(audioSec) * ESTIMATE.perAudioSec;
  return { inputTokens: ESTIMATE.prompt + media, outputTokens: ESTIMATE.output };
}
