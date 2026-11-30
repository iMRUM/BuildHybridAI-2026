// Gemini Developer API paid tier, Standard, USD per 1M tokens.
// Source: https://aistudio.google.com/docs/pricing (checked 2026-11-21).
// gemini-3.5-flash-lite: "$0.30 (text / image / video / audio)" in, $2.50 out.
// gemini-3.8-flash: $0.75 in / $3.75 out through 2026-12-31 ($1.50 / $7.50 from 2027-01-01); no audio split.
// gemini-3.8-flash-lite-tts (P98, checked 2026-11-30): $0.50 (text) in, $6.00 (audio) out through 2026-12-31.
// The 3.1 TTS preview it replaced shut down on 2026-11-17.
// Its own table (not tools/harness/src/pricing.ts, which P46 owns, and which has no audio or TTS rates).

export const PRICES_CHECKED = "2026-11-30";
export const PRICES: Record<string, { textInPerM: number; audioInPerM: number; outPerM: number }> = {
  "gemini-3.5-flash-lite": { textInPerM: 0.3, audioInPerM: 0.3, outPerM: 2.5 },
  "gemini-3.8-flash": { textInPerM: 0.75, audioInPerM: 0.75, outPerM: 3.75 },
  "gemini-3.8-flash-lite-tts": { textInPerM: 0.5, audioInPerM: 0.5, outPerM: 6.0 },
};

export type UsageMetadataLike = {
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  thoughtsTokenCount?: number;
  promptTokensDetails?: { modality: string; tokenCount?: number }[];
};

export function usageCostUsd(u: UsageMetadataLike, model: string): number {
  const p = PRICES[model];
  if (!p) throw new Error(`No price for model "${model}"; add it to tools/voiceeval/src/pricing.ts`);
  const prompt = u.promptTokenCount ?? 0;
  const audio = (u.promptTokensDetails ?? []).filter((d) => d.modality === "AUDIO").reduce((a, d) => a + (d.tokenCount ?? 0), 0);
  const out = (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0);
  return (audio * p.audioInPerM + Math.max(0, prompt - audio) * p.textInPerM + out * p.outPerM) / 1e6;
}
