// Named moments in a take (seconds from t0), used to cut the edit (P19).

export const MARK_ORDER = [
  "hubReady",
  "fireTrigger",
  "fireOnDevice",
  "fireCloud",
  "mainAlert",
  "siren",
  "escalated",
  "ruleTyped",
  "ruleSaved",
  "catMatch",
  "bark",
  "catGone",
  "fallOnDevice",
  "fallCloud",
  "checkinAsk",
  "checkinNoAnswer",
  "backupFallAlert",
  "infoOpen",
  "takeEnd",
] as const;

export type MarkName = (typeof MARK_ORDER)[number];
export type Marks = Record<MarkName, number>;

/** Pairs [a, b] where b must not come before a. Marks that happen together (siren and the push) are not paired. */
const AFTER: [MarkName, MarkName][] = [
  ["fireTrigger", "fireOnDevice"],
  ["fireOnDevice", "fireCloud"],
  ["fireCloud", "mainAlert"],
  ["fireCloud", "siren"],
  ["mainAlert", "escalated"],
  ["ruleTyped", "ruleSaved"],
  ["ruleSaved", "catMatch"],
  ["catMatch", "bark"],
  ["catMatch", "catGone"],
  ["fallOnDevice", "fallCloud"],
  ["fallCloud", "checkinAsk"],
  ["checkinAsk", "checkinNoAnswer"],
  ["checkinNoAnswer", "backupFallAlert"],
  ["escalated", "ruleTyped"],
  ["catGone", "fallOnDevice"],
  ["backupFallAlert", "infoOpen"],
  ["infoOpen", "takeEnd"],
];

/** Problems with a take's marks; empty means the edit can be built from them. */
export function validateMarks(m: Partial<Marks>): string[] {
  const out: string[] = [];
  for (const n of MARK_ORDER) if (typeof m[n] !== "number") out.push(`missing ${n}`);
  for (const [a, b] of AFTER) {
    const ta = m[a], tb = m[b];
    if (typeof ta === "number" && typeof tb === "number" && tb < ta) out.push(`${b} (${tb}) before ${a} (${ta})`);
  }
  return out;
}
