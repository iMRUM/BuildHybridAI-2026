// The video's beats: timing targets, narration, and which take marks each beat shows (P19 spec).
import data from "../script.json";

export type BeatId = "story" | "intro" | "fire" | "cat" | "fall" | "hybrid" | "end";

export type Beat = {
  id: BeatId;
  targetSec: [number, number];
  narration: string;
  captions?: string[];
  takeMarks?: string[];
};

export const MAX_SEC = 175;

export function loadScript(): Beat[] {
  return data.beats as Beat[];
}

/** Problems with the script; empty means it is fine. `redact` holds words (real names) that must never be spoken. */
export function validateScript(beats: Beat[], redact: string[] = []): string[] {
  const problems: string[] = [];
  let prevEnd = 0;
  for (const b of beats) {
    const [start, end] = b.targetSec;
    if (start < prevEnd) problems.push(`${b.id}: starts at ${start} s, before the previous beat ends (${prevEnd} s)`);
    if (end <= start) problems.push(`${b.id}: ends before it starts`);
    if (end > MAX_SEC) problems.push(`${b.id}: ends at ${end} s, past ${MAX_SEC} s`);
    if (/\S+@\S+/.test(b.narration)) problems.push(`${b.id}: narration contains an email address`);
    const lower = b.narration.toLowerCase();
    for (const w of redact) if (w && lower.includes(w.toLowerCase())) problems.push(`${b.id}: narration says "${w}"`);
    prevEnd = end;
  }
  return problems;
}
