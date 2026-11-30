// TTS voice comparison: candidates, phrases and the choice rule (P49). Pure.

/** The app's real spoken lines: critical alertText in the router's style (web/src/inference/text/fixtures.ts) and speak phrases. */
export const PHRASES = [
  "Smoke near the stove in the Kitchen and no one is in the room.",
  "Someone has fallen in the Hallway and is not moving.",
  "Fire in the Living room. Nobody has been seen there for two minutes.",
  "A smoke alarm is sounding in the Kitchen.",
  "Glass breaking in the Living room.",
  "A baby is crying in the Nursery.",
  "Off the counter!",
  "Please check on Grandma in the Bedroom.",
];

/** Today's voice first, then prebuilt voices from the Gemini TTS docs (firm, clear and bright ones). */
export const VOICES = ["Kore", "Charon", "Puck", "Orus", "Achird", "Sulafat"];

/** The comparison's jobs: every voice × phrase, or `voices=Kore,Puck` and `phrases=N` (the first N) from the page URL (P98). */
export function voiceJobs(params: URLSearchParams): { voice: string; phrase: string }[] {
  const named = params.get("voices")?.split(",").map((v) => v.trim()).filter((v) => VOICES.includes(v));
  const n = Number(params.get("phrases"));
  const phrases = Number.isInteger(n) && n > 0 ? PHRASES.slice(0, n) : PHRASES;
  return (named?.length ? named : VOICES).flatMap((voice) => phrases.map((phrase) => ({ voice, phrase })));
}

/** The number of distinct phrases a run says per voice (P109): `phrases=N` can run fewer than PHRASES. */
export function phrasesPerVoice(jobs: { voice: string; phrase: string }[]): number {
  return new Set(jobs.map((j) => j.phrase)).size;
}

export type PhraseResult = { voice: string; phrase: string; clean: number; noisy: number; usd: number; seconds: number };
export type VoiceRow = { voice: string; clarity: number; clean: number; usdPerPhrase: number; seconds: number };

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / (xs.length || 1);
const round = (x: number) => Math.round(x * 1e9) / 1e9;

export function voiceRows(results: PhraseResult[]): VoiceRow[] {
  const voices = [...new Set(results.map((r) => r.voice))];
  return voices.map((voice) => {
    const rs = results.filter((r) => r.voice === voice);
    return {
      voice,
      clarity: round(mean(rs.map((r) => r.noisy))),
      clean: round(mean(rs.map((r) => r.clean))),
      usdPerPhrase: round(mean(rs.map((r) => r.usd))),
      seconds: round(mean(rs.map((r) => r.seconds))),
    };
  });
}

/**
 * Highest mean noisy clarity; among voices within 2 points of the best, the cheaper, then the
 * shorter. Switches from `current` only if the pick is at least 3 points clearer than it.
 */
export function pickVoice(rows: { voice: string; clarity: number; usdPerPhrase: number; seconds: number }[], current = "Kore"): { voice: string; why: string } {
  const best = Math.max(...rows.map((r) => r.clarity));
  const near = rows
    .filter((r) => r.clarity >= best - 0.02 - 1e-9)
    .sort((a, b) => a.usdPerPhrase - b.usdPerPhrase || a.seconds - b.seconds || b.clarity - a.clarity);
  const pick = near[0];
  const cur = rows.find((r) => r.voice === current);
  if (cur && pick.voice !== current && pick.clarity < cur.clarity + 0.03 - 1e-9)
    return { voice: current, why: `${pick.voice} (${(pick.clarity * 100).toFixed(1)}) is not 3 points clearer than ${current} (${(cur.clarity * 100).toFixed(1)})` };
  return { voice: pick.voice, why: `clearest within 2 points at the lowest cost (${(pick.clarity * 100).toFixed(1)})` };
}
