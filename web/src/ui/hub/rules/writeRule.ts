// Plain-English rule writer (P37): turns the model's JSON draft into a CustomRuleInput the form
// can show, or a clear reason it couldn't. Minor problems are repaired with a note.
import { CapReachedError } from "../../../inference/router/cap";
import { RULE_DRAFT_JSON_SCHEMA, ruleDraftCloudSchema, ruleWriterPrompt, type AnswerSource, type TextAssistant } from "../../../inference/text";
import {
  BUILTIN_SOUNDS,
  DEFAULT_COOLDOWN_SEC,
  MAX_ACTIONS,
  MAX_COOLDOWN_SEC,
  MAX_DETECT,
  SEVERITIES,
  SOUND_TARGETS,
  roomKey,
  validateCustomRule,
  type Action,
  type CustomRuleInput,
  type Severity,
  type Source,
  type SoundTarget,
} from "../../../rules/model";
import { labelFrom, nameFromDetect } from "./draft";

/** Why a draft failed (P88): an unreachable model is not the owner's wording, and the form takes over. */
export type WriteFailCause = "unreachable" | "unparsed" | "cap";
export type WriteResult =
  | { ok: true; draft: CustomRuleInput; notes: string[]; source: AnswerSource; cooldownStated: boolean }
  | { ok: false; message: string; cause: WriteFailCause };

export const UNREACHABLE_MESSAGE = "Gemini couldn't be reached. Your sentence is in Advanced below: pick where and what happens, then save.";
/** `cooldownStated` (P105): the sentence or the model set a cooldown, so the form shows Custom, not Default. */
type Parsed = { ok: true; draft: CustomRuleInput; notes: string[]; cooldownStated: boolean } | { ok: false; reason: string };

/** The prompt's "not stated" value; P105 turns it into the alert type's default. */
const DEFAULT_COOLDOWN = 30;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

export function failMessage(reason: string): string {
  return `Couldn't turn that into a rule: ${reason}. Try rephrasing, or fill in the form yourself.`;
}

function unfence(text: string): string {
  const m = text.trim().match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return m ? m[1] : text;
}

function parseActions(raw: unknown, notes: string[]): Action[] {
  const out: Action[] = [];
  let dropped = false;
  for (const a of Array.isArray(raw) ? raw : []) {
    if (!isObj(a)) {
      dropped = true;
      continue;
    }
    if (a.type === "push" || a.type === "siren" || a.type === "escalate") {
      if (!out.some((x) => x.type === a.type)) out.push({ type: a.type });
    } else if (a.type === "sound" && (BUILTIN_SOUNDS as readonly unknown[]).includes(a.sound)) {
      const on: SoundTarget = SOUND_TARGETS.includes(a.on as SoundTarget) ? (a.on as SoundTarget) : "detecting";
      if (!out.some((x) => x.type === "sound" && x.sound === a.sound && x.on === on)) out.push({ type: "sound", sound: a.sound as string, on });
    } else dropped = true;
  }
  if (dropped) notes.push("Left out an action Hearthguard doesn't have.");
  return out;
}

/** Escalation without a first alert would page the backups for something nobody was told about. Runs last. */
function pushBeforeEscalate(actions: Action[]): Action[] {
  const out = actions.some((x) => x.type === "escalate") && !actions.some((x) => x.type === "push") ? [{ type: "push" } as Action, ...actions] : actions;
  return out.slice(0, MAX_ACTIONS);
}

function parseCooldown(raw: unknown, notes: string[]): number {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return DEFAULT_COOLDOWN;
  const n = Math.round(raw);
  const c = Math.min(MAX_COOLDOWN_SEC, Math.max(0, n));
  if (c !== n) notes.push(`Cooldown adjusted to ${c} s.`);
  return c;
}

function mapRooms(raw: unknown, visual: boolean, sources: Source[], notes: string[]): CustomRuleInput["sources"] {
  const kind = visual ? "video" : "audio";
  const ids: string[] = [];
  const rooms = Array.isArray(raw) ? raw : [];
  // Naming every room in the home (Nano does, for "if the dog barks") means the whole home.
  const homeKeys = new Set(sources.map((s) => roomKey(s.room)));
  const named = new Set(rooms.filter((r): r is string => typeof r === "string" && r.trim() !== "").map(roomKey));
  if (homeKeys.size > 1 && [...homeKeys].every((k) => named.has(k))) return "all";
  const missing: string[] = [];
  for (const room of rooms) {
    if (typeof room !== "string" || !room.trim()) continue;
    const key = roomKey(room);
    const hits = sources.filter((s) => s.modalities.includes(kind) && roomKey(s.room) === key);
    if (hits.length === 0 && !missing.includes(room.trim())) missing.push(room.trim());
    for (const s of hits) if (!ids.includes(s.id)) ids.push(s.id);
  }
  const what = visual ? "camera" : "mic";
  const fallback = visual ? "so it watches all cameras." : "so it listens to all mics.";
  for (const room of missing) notes.push(`No ${what} in "${room}", ${ids.length ? "so it was left out." : fallback}`);
  return ids.length ? ids : "all";
}

const SOUND_WORDS = BUILTIN_SOUNDS.filter((s) => s !== "siren").join("|");
// A command ("bark if…", "chime everywhere when…", "clap to scare the cat if…", "play a chime"),
// not a noun phrase ("Chime from the front door", "Clap of thunder at night").
const SOUND_ASK = new RegExp(
  `^\\s*(${SOUND_WORDS})(\\s+everywhere)?(?:\\s+to\\s+[^,.?!]*?)?\\s+(?:if|when|whenever)\\b|\\bplay (?:a |the )?(${BUILTIN_SOUNDS.join("|")})\\b(\\s+everywhere)?`,
  "i",
);
const TELL_ME = /\b(tell|let me know|alert|notify|warn|ping|message)\b/i;

/** Nano often misses "bark if…": add the sound from the owner's own words when the model chose none. */
function soundFromSentence(sentence: string, actions: Action[]): Action[] {
  const m = sentence.match(SOUND_ASK);
  if (!m || actions.some((a) => a.type === "sound")) return actions;
  const sound = (m[1] ?? m[3]).toLowerCase();
  const on: SoundTarget = m[2] || m[4] ? "all" : "detecting";
  const rest = actions.filter((a) => a.type !== "push" || TELL_ME.test(sentence));
  return [...rest, { type: "sound", sound, on }];
}

// "call my backup contacts", "text the backups", "escalate": the model sometimes leaves escalate out.
const BACKUPS = /\b(?:call|text|phone|ring|tell|notify|alert|contact|page|message)\b[^.?!]*\bbackups?\b|\bescalate\b/i;

function escalateFromSentence(sentence: string, actions: Action[]): Action[] {
  return BACKUPS.test(sentence) && !actions.some((a) => a.type === "escalate") ? [...actions, { type: "escalate" }] : actions;
}

const UNIT_SEC: Record<string, number> = { second: 1, sec: 1, minute: 60, min: 60, hour: 3600, hr: 3600, day: 86_400 };
const UNIT = "(second|sec|minute|min|hour|hr|day)s?";
// "once an hour", "once every 2 hours", "no more than once a day". Tried first, so it wins over an
// earlier "every day" (P112 review).
const ONCE_COOLDOWN = new RegExp(`\\bonce\\s+(?:an?|per|every)\\s+(?:(\\d+)\\s*)?${UNIT}\\b`, "i");
// "not more than every 10 minutes", "every hour", "every half hour" (P112). A bare "every second",
// "every minute" or "every day" says how often the event happens, so only "every hour" stands alone.
const EVERY_COOLDOWN = new RegExp(`\\bevery\\s+(?:(\\d+)\\s*${UNIT}|(hour|hr)s?|(half)\\s+(?:an\\s+)?hour)\\b`, "i");

/** Seconds a sentence states as a cooldown, or null when it states none. */
function statedSeconds(sentence: string): number | null {
  const once = sentence.match(ONCE_COOLDOWN);
  if (once) return Number(once[1] ?? 1) * UNIT_SEC[once[2].toLowerCase()];
  const every = sentence.match(EVERY_COOLDOWN);
  if (!every) return null;
  if (every[4]) return UNIT_SEC.hour / 2;
  if (every[3]) return UNIT_SEC.hour;
  return Number(every[1]) * UNIT_SEC[every[2].toLowerCase()];
}

/** A cooldown the owner stated replaces the default; a value the model chose itself is kept.
 *  Nothing stated: the alert type's default (P105). */
function cooldownFromSentence(sentence: string, cooldown: number, severity: Severity): { sec: number; stated: boolean } {
  if (cooldown !== DEFAULT_COOLDOWN) return { sec: cooldown, stated: true };
  const sec = statedSeconds(sentence);
  if (sec === null) return { sec: DEFAULT_COOLDOWN_SEC[severity], stated: false };
  return { sec: Math.min(MAX_COOLDOWN_SEC, Math.max(0, sec)), stated: true };
}

// Questions, greetings and reminders are not rules, whatever the model says. "Can you tell me if…"
// and "will you let me know when…" are requests, so they stay rules.
const NOT_A_RULE =
  /^\s*(?:remind me\b|(?:hello|hi|hey)\b|(?:what|what's|whats|how|who|why|which)\b|(?:do|does|did|is|are|am|was|were)\s+(?:i|you|we|there|it)\b.*\?\s*$)/is;

export function parseRuleDraft(text: string, sources: Source[], sentence = ""): Parsed {
  let raw: unknown;
  try {
    raw = JSON.parse(unfence(text));
  } catch {
    return { ok: false, reason: "the reply wasn't valid JSON" };
  }
  if (!isObj(raw)) return { ok: false, reason: "the reply wasn't a rule" };
  if (raw.understood === false || NOT_A_RULE.test(sentence)) return { ok: false, reason: "it didn't read as something to watch or listen for" };
  if (typeof raw.detect !== "string" || !raw.detect.trim()) return { ok: false, reason: "it didn't say what to watch for" };
  if (raw.modality !== "visual" && raw.modality !== "audio") return { ok: false, reason: "it didn't say whether to look or listen" };

  const notes: string[] = [];
  // Nano sometimes writes "An cat"; fix the article before a consonant.
  const detect = raw.detect
    .trim()
    .replace(/\s+/g, " ")
    .replace(/^An (?=[b-df-hj-np-tv-z])/i, "A ")
    .slice(0, MAX_DETECT);
  let severity: Severity = "info";
  if (SEVERITIES.includes(raw.severity as Severity)) severity = raw.severity as Severity;
  else notes.push("Severity set to Info.");

  const cooldown = cooldownFromSentence(sentence, parseCooldown(raw.cooldownSec, notes), severity);
  const draft: CustomRuleInput = {
    name: nameFromDetect(detect),
    // P91: the camera card's chip text; the model's 2-3 words, else cut from what to watch for.
    label: labelFrom(typeof raw.label === "string" && raw.label.trim() ? raw.label : detect),
    detect,
    modality: raw.modality,
    sources: mapRooms(raw.rooms, raw.modality === "visual", sources, notes),
    severity,
    actions: pushBeforeEscalate(escalateFromSentence(sentence, soundFromSentence(sentence, parseActions(raw.actions, notes)))),
    cooldownSec: cooldown.sec,
    confirmInCloud: false,
    enabled: true,
  };
  const errs = validateCustomRule(draft);
  if (errs.length) return { ok: false, reason: errs[0] };
  return { ok: true, draft, notes, cooldownStated: cooldown.stated };
}

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

export async function writeRule(assistant: TextAssistant, sentence: string, sources: Source[]): Promise<WriteResult> {
  const rooms = [...new Map(sources.map((s) => [roomKey(s.room), s.room.trim()])).values()].filter(Boolean);
  try {
    const answer = await assistant.ask(ruleWriterPrompt(sentence, rooms), {
      json: { device: RULE_DRAFT_JSON_SCHEMA, cloud: ruleDraftCloudSchema() },
      kind: "ruleWriter",
    });
    const parsed = parseRuleDraft(answer.text, sources, sentence);
    if (!parsed.ok) return { ok: false, message: failMessage(parsed.reason), cause: "unparsed" };
    return { ...parsed, source: answer.source };
  } catch (e) {
    if (e instanceof CapReachedError) return { ok: false, message: e.message, cause: "cap" };
    // SDK errors ("kErrorUnknown", App Check 403s) mean nothing to the owner; keep them for debugging.
    console.warn("rule writer:", msg(e));
    return { ok: false, message: UNREACHABLE_MESSAGE, cause: "unreachable" };
  }
}
