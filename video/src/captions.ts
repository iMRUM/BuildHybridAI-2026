// Captions for the narration (P19). The TTS gives no word timings, so each chunk's time is its share of the
// narration's characters. Chunks end at sentence ends and hold at most 8 words.
import type { Caption } from "@remotion/captions";

const MAX_WORDS = 8;

function chunk(sentence: string): string[] {
  const words = sentence.split(" ");
  const n = Math.ceil(words.length / MAX_WORDS);
  const per = Math.ceil(words.length / n);
  const out: string[] = [];
  for (let i = 0; i < words.length; i += per) out.push(words.slice(i, i + per).join(" "));
  return out;
}

export function captionChunks(narration: string, startSec: number, durSec: number): Caption[] {
  const sentences = narration.match(/[^.!?]+[.!?]+/g)?.map((s) => s.trim()) ?? [narration.trim()];
  const parts = sentences.flatMap(chunk);
  const chars = parts.reduce((a, p) => a + p.length, 0);
  const out: Caption[] = [];
  let at = startSec * 1000;
  const end = (startSec + durSec) * 1000;
  parts.forEach((text, i) => {
    const next = i === parts.length - 1 ? end : Math.round(at + (durSec * 1000 * text.length) / chars);
    out.push({ text, startMs: Math.round(at), endMs: next, timestampMs: null, confidence: null });
    at = next;
  });
  return out;
}

const ts = (ms: number) => {
  const h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, s = Math.floor(ms / 1000) % 60, r = ms % 1000;
  const p = (x: number, n = 2) => String(x).padStart(n, "0");
  return `${p(h)}:${p(m)}:${p(s)},${p(r, 3)}`;
};

export function toSrt(captions: Caption[]): string {
  return captions.map((c, i) => `${i + 1}\n${ts(c.startMs)} --> ${ts(c.endMs)}\n${c.text}\n`).join("\n");
}
