// Fixed checks for the text eval (P48). Rule-writer replies go through the app's own
// parseRuleDraft, so a case is graded on exactly what the New rule form would show.
import { roomKey, type Action, type Source } from "../../../web/src/rules/model";
import { parseRuleDraft } from "../../../web/src/ui/hub/rules/writeRule";
import type { ActionKey, Home, LogCase, RuleCase } from "./cases";

export type Check = { name: string; pass: boolean; detail?: string };
export type RuleGrade = { pass: boolean; checks: Check[]; notes: string[] };

const actionKey = (a: Action): string => (a.type === "sound" ? `sound:${a.sound}` : a.type);

/** Rooms a draft covers. "all" means every room with a source of the needed kind. */
function coveredRooms(sel: string[] | "all", sources: Source[], kind: "video" | "audio"): Set<string> {
  const pool = sources.filter((s) => s.modalities.includes(kind));
  const picked = sel === "all" ? pool : pool.filter((s) => sel.includes(s.id));
  return new Set(picked.map((s) => roomKey(s.room)));
}

const sameSet = (a: Set<string>, b: Set<string>) => a.size === b.size && [...a].every((x) => b.has(x));

export function gradeRule(c: RuleCase, home: Home, replyText: string): RuleGrade {
  const parsed = parseRuleDraft(replyText, home.sources, c.sentence);
  const e = c.expect;
  if (!e.ok) {
    const checks = [{ name: "ok", pass: !parsed.ok, detail: parsed.ok ? `drafted "${parsed.draft.detect}"` : undefined }];
    return { pass: checks[0].pass, checks, notes: [] };
  }
  if (!parsed.ok) return { pass: false, checks: [{ name: "ok", pass: false, detail: parsed.reason }], notes: [] };
  const d = parsed.draft;
  const checks: Check[] = [{ name: "ok", pass: true }];
  if (e.modality) checks.push({ name: "modality", pass: d.modality === e.modality, detail: d.modality });
  if (e.rooms !== undefined) {
    const kind = (e.modality ?? d.modality) === "audio" ? "audio" : "video";
    const got = coveredRooms(d.sources, home.sources, kind);
    const want = e.rooms === "all" ? coveredRooms("all", home.sources, kind) : new Set(e.rooms.map(roomKey));
    checks.push({ name: "rooms", pass: sameSet(got, want), detail: d.sources === "all" ? "all" : [...got].join(", ") });
  }
  const keys = d.actions.map(actionKey);
  for (const a of e.actionsInclude ?? []) checks.push({ name: `action:${a}`, pass: keys.includes(a), detail: keys.join(", ") });
  for (const a of e.actionsExclude ?? []) checks.push({ name: `no-action:${a}`, pass: !keys.includes(a as ActionKey), detail: keys.join(", ") });
  if (e.severity) checks.push({ name: "severity", pass: e.severity.includes(d.severity), detail: d.severity });
  if (e.cooldownSec !== undefined) checks.push({ name: "cooldown", pass: d.cooldownSec === e.cooldownSec, detail: String(d.cooldownSec) });
  return { pass: checks.every((x) => x.pass), checks, notes: parsed.notes };
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Whole-word (or whole-phrase) match, case-insensitive; spaces in a phrase match any whitespace. */
function hasWord(text: string, word: string): boolean {
  const pattern = escapeRe(word.trim()).replace(/\s+/g, "\\s+");
  return new RegExp(`(^|[^\\p{L}\\p{N}])${pattern}($|[^\\p{L}\\p{N}])`, "iu").test(text);
}

const sentenceCount = (s: string) => s.split(/[.!?](?:\s|$)/).filter((x) => x.trim() !== "").length;
const DONT_KNOW = /^\s*i\s+don['’]t\s+know/i;
const MARKDOWN = /\*\*|__|^\s*#|^\s*[-*]\s/m;

export function checkLog(c: LogCase, answer: string): Check[] {
  const a = answer.trim();
  if (!a) return [{ name: "answered", pass: false }];
  const checks: Check[] = [];
  for (const group of c.expect.mention) checks.push({ name: `mention:${group[0]}`, pass: group.some((w) => hasWord(a, w)) });
  for (const w of c.expect.notMention) checks.push({ name: `not:${w}`, pass: !hasWord(a, w) });
  checks.push({ name: "dontKnow", pass: DONT_KNOW.test(a) === c.expect.dontKnow });
  const max = c.kind === "digest" ? 4 : 3;
  const n = sentenceCount(a);
  checks.push({ name: "length", pass: n <= max, detail: `${n} sentences` });
  checks.push({ name: "plain", pass: !MARKDOWN.test(a) });
  return checks;
}
