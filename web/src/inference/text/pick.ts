// Grounded digest and Ask (P56): the model only picks numbered log lines; the app writes every
// sentence from the event data, so counts, rooms, times and statuses are never the model's.
import { Schema, type ObjectSchema } from "firebase/ai";
import { clockFormat, type CompactLog, type LogLine } from "./compact";

export const MAX_PICKED = 3;
const ANSWERS = ["events", "none", "unknown"] as const;
const REPLIES = ["yes", "no"] as const;
/** `reply` is the model's yes/no for a yes/no question; the app drops a yes that the data contradicts. */
export type Pick = { answer: (typeof ANSWERS)[number]; lines: number[]; reply?: (typeof REPLIES)[number] };
type Opts = { now: number; timeZone?: string };

/** JSON Schema for Nano's response constraint. */
export const PICK_JSON_SCHEMA = {
  type: "object",
  properties: {
    answer: { type: "string", enum: [...ANSWERS] },
    lines: { type: "array", items: { type: "integer", minimum: 1 } },
    reply: { type: "string", enum: [...REPLIES] },
  },
  required: ["answer", "lines"],
} as const;

/** The same shape for the cloud model. */
export function pickCloudSchema(): ObjectSchema {
  return Schema.object({
    properties: {
      answer: Schema.enumString({ enum: [...ANSWERS] }),
      lines: Schema.array({ items: Schema.integer() }),
      reply: Schema.enumString({ enum: [...REPLIES] }),
    },
    optionalProperties: ["reply"],
  });
}

function unfence(text: string): string {
  const m = text.trim().match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return m ? m[1] : text;
}

/** Only a pick the app can trust: valid JSON, known answer, every line shown, no duplicates. */
export function parsePick(text: string, log: CompactLog): { ok: true; pick: Pick } | { ok: false; reason: string } {
  let raw: unknown;
  try {
    raw = JSON.parse(unfence(text));
  } catch {
    return { ok: false, reason: "not JSON" };
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return { ok: false, reason: "not an object" };
  const { answer, lines, reply } = raw as { answer?: unknown; lines?: unknown; reply?: unknown };
  if (!ANSWERS.includes(answer as Pick["answer"])) return { ok: false, reason: "unknown answer" };
  if (answer !== "events") return { ok: true, pick: { answer: answer as Pick["answer"], lines: [] } };
  if (!Array.isArray(lines) || lines.length === 0) return { ok: false, reason: "no lines" };
  const max = log.lines.length;
  if (!lines.every((x) => Number.isInteger(x) && x >= 1 && x <= max)) return { ok: false, reason: "a line that isn't in the log" };
  if (new Set(lines).size !== lines.length) return { ok: false, reason: "a line picked twice" };
  const pick: Pick = { answer: "events", lines: (lines as number[]).slice(0, MAX_PICKED) };
  if (REPLIES.includes(reply as Pick["reply"] & string)) pick.reply = reply as Pick["reply"];
  return { ok: true, pick };
}

function statusPhrase(l: LogLine): string {
  if (l.dismissed) return `dismissed by the cloud check, ${l.count === 1 ? "one false alarm" : `${l.count} false alarms`} avoided`;
  if (l.falseAlarm) return `${l.statusWords}, so not real`;
  return l.statusWords;
}

export function lineSentence(l: LogLine, opts: Opts): string {
  const clock = clockFormat(opts.timeZone);
  const t = (at: number) => clock(at, opts.now);
  // "at the Front door", "in the Kitchen".
  const where = `${/\b(door|porch|gate|entrance|driveway)$/i.test(l.room.trim()) ? "at" : "in"} the ${l.room}`;
  const head = l.count > 1 ? `${l.ruleName}, ${l.count} times ${where}, ${t(l.firstAt)}–${t(l.lastAt)}` : `${l.ruleName} ${where} at ${t(l.lastAt)}`;
  return `${head}: ${statusPhrase(l)}.`;
}

const picked = (pick: Pick, log: CompactLog) => pick.lines.map((n) => log.lines[n - 1]).filter(Boolean);

export const NOTHING_DETECTED = "Nothing was detected for that in the last 24 hours.";
export const DONT_KNOW = "I don't know. The log covers the last 24 hours and has nothing about that.";

export function renderAsk(pick: Pick, log: CompactLog, opts: Opts): string {
  if (pick.answer === "none") return NOTHING_DETECTED;
  if (pick.answer === "unknown") return DONT_KNOW;
  const ls = picked(pick, log);
  // The data bounds the model's yes/no: "yes" needs a real event among the picked lines, "no" needs
  // every picked line to be a false alarm. Anything else is dropped and the facts speak alone.
  const anyReal = ls.some((l) => !l.falseAlarm);
  const reply = (pick.reply === "yes" && anyReal) || (pick.reply === "no" && !anyReal) ? pick.reply : undefined;
  const body = ls.map((l) => lineSentence(l, opts)).join(" ");
  return reply ? `${reply === "yes" ? "Yes" : "No"}: ${body}` : body;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** Event types or false alarms named in the digest's first sentence. */
const MAX_NAMED = 6;

export function renderDigest(pick: Pick, log: CompactLog, opts: Opts): string {
  const h = log.header;
  if (h.total === 0) return "Nothing happened while you were away.";
  if (h.real === 0) {
    const named = h.falseAlarmList.slice(0, MAX_NAMED);
    const more = h.falseAlarmList.length - named.length;
    return `${plural(h.falseAlarms, "false alarm")} avoided while you were out (${named.join("; ")}${more > 0 ? `; and ${more} more` : ""}), and nothing real happened.`;
  }
  // Every event type is named from the exact tally, so a type the model didn't pick is still mentioned.
  const types = h.byType.slice(0, MAX_NAMED).map(([t, c]) => `${t} ${c}`);
  const moreTypes = h.byType.length - types.length;
  const totals =
    `${plural(h.total, "event")} while you were out: ${h.real} real (${types.join(", ")}${moreTypes > 0 ? `, and ${moreTypes} more types` : ""})` +
    (h.falseAlarms ? `, ${plural(h.falseAlarms, "false alarm")} avoided` : "") +
    (h.unacked ? `; ${h.unacked} not acknowledged` : "; all acknowledged") +
    // P59: an escalation that reached nobody is the most serious thing to say, so the first sentence names it.
    (h.unreached ? `; ${plural(h.unreached, "alert")} couldn't reach your backup contacts` : "") +
    // P65: partial reach is next: never let it read as fully escalated.
    (h.partial ? `; ${plural(h.partial, "alert")} reached only some of your backup contacts` : "") +
    ".";
  const rest = pick.answer === "events" ? picked(pick, log).map((l) => lineSentence(l, opts)) : [];
  return [totals, ...rest].join(" ");
}
