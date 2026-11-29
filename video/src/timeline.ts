// Turns the script and a take's marks into the edit's shot list (P19).
import { MAX_SEC, type Beat, type BeatId } from "./script";
import { validateMarks, type MarkName, type Marks } from "../capture/marks";

export const CUT_CAPTIONS = {
  escalation: "A minute later, nobody answered",
  checkin: "10-second wait shortened",
  later: "Moments later",
} as const;

export type Shot = {
  beat: BeatId;
  fromSec: number;
  durSec: number;
  source: { kind: "broll" | "take" | "card"; inSec?: number };
  cutCaption?: string;
};

/** A take segment: starts at `in`, must keep `key` plus 1.5 s, may run to `out`. */
type Seg = { in: number; key: number; out: number; cutCaption?: string };
const KEEP_AFTER_KEY = 1.5;
const GAP_FOR_CUT = 8;

function segsFor(id: BeatId, m: Marks): Seg[] {
  const seg = (inAt: number, key: number, out: number, cutCaption?: string): Seg => ({ in: Math.max(0, inAt), key, out, cutCaption });
  /** Second segment, or merged into the first when the gap is short. */
  const join = (a: Seg, b: Seg, gap = GAP_FOR_CUT): Seg[] => (b.in - a.out > gap ? [a, b] : [{ ...a, key: Math.max(a.key, b.key), out: Math.max(a.out, b.out) }]);
  switch (id) {
    case "intro":
      return [seg(m.catGone + 3, m.catGone + 8, m.catGone + 20)];
    case "fire": {
      const a = seg(m.fireTrigger - 2, Math.max(m.mainAlert, m.siren), Math.max(m.mainAlert, m.siren) + 6);
      return join(a, seg(m.escalated - 2, m.escalated, m.escalated + 8, CUT_CAPTIONS.escalation));
    }
    case "cat": {
      const typing = seg(m.ruleTyped - 6, m.ruleSaved, m.ruleSaved + 3);
      const match = seg(m.catMatch - 3, m.bark, m.bark + 6, CUT_CAPTIONS.later);
      const gone = seg(m.catGone - 3, m.catGone, m.catGone + 4, CUT_CAPTIONS.later);
      const out = join(typing, match);
      const last = out.pop()!;
      return [...out, ...join(last, gone)];
    }
    case "fall": {
      const a = seg(m.fallOnDevice - 2, m.checkinAsk + 3, m.checkinAsk + 5);
      return join(a, seg(m.checkinNoAnswer - 2, m.backupFallAlert, m.backupFallAlert + 6, CUT_CAPTIONS.checkin), 2);
    }
    case "hybrid":
      return [seg(m.infoOpen - 1, m.infoOpen + 4, m.takeEnd)];
    default:
      return [];
  }
}

/** Fits segments into `dur` seconds: trims tails (never cutting a key moment), or lengthens the last one. */
function fit(segs: Seg[], dur: number): { inSec: number; durSec: number; cutCaption?: string }[] {
  const natural = segs.map((s) => s.out - s.in);
  const minimal = segs.map((s) => s.key + KEEP_AFTER_KEY - s.in);
  let lens = [...natural];
  const sum = natural.reduce((a, b) => a + b, 0);
  if (sum > dur) {
    const slack = natural.map((n, i) => n - minimal[i]);
    const slackSum = slack.reduce((a, b) => a + b, 0);
    const cut = Math.min(sum - dur, slackSum);
    lens = natural.map((n, i) => n - (slackSum ? (cut * slack[i]) / slackSum : 0));
  } else {
    lens[lens.length - 1] += dur - sum;
  }
  return segs.map((s, i) => ({ inSec: s.in, durSec: lens[i], cutCaption: s.cutCaption }));
}

export function buildTimeline(beats: Beat[], marks: Marks, voSec: Partial<Record<BeatId, number>>): Shot[] {
  const problems = validateMarks(marks).filter((p) => p.startsWith("missing"));
  if (problems.length) throw new Error(`marks: ${problems.join(", ")}`);
  const shots: Shot[] = [];
  let at = 0;
  for (const b of beats) {
    const target = b.targetSec[1] - b.targetSec[0];
    const dur = Math.max(target, (voSec[b.id] ?? 0) + 0.5);
    const segs = segsFor(b.id, marks);
    if (!segs.length) {
      shots.push({ beat: b.id, fromSec: at, durSec: dur, source: { kind: b.id === "story" ? "broll" : "card" } });
      at += dur;
      continue;
    }
    for (const f of fit(segs, dur)) {
      shots.push({ beat: b.id, fromSec: at, durSec: f.durSec, source: { kind: "take", inSec: f.inSec }, ...(f.cutCaption && { cutCaption: f.cutCaption }) });
      at += f.durSec;
    }
  }
  if (at > MAX_SEC) throw new Error(`timeline runs ${at.toFixed(1)} s, past ${MAX_SEC} s`);
  return shots;
}

export type { MarkName };
