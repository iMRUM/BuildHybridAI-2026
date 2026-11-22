// Case types and load-time validation for the text eval (P48). Pure; no Firebase calls.
import { BUILTIN_SOUNDS, roomKey, SEVERITIES, type Severity, type Source } from "../../../web/src/rules/model";
import { eventFromSpec, type EventSpec } from "../../../web/src/inference/text/fixtures";
import type { EventDoc } from "../../../web/src/rules/model";

export type Home = { id: string; sources: Source[] };
export type ActionKey = "push" | "siren" | "escalate" | `sound:${string}`;

export type RuleCase = {
  id: string;
  tag: string;
  sentence: string;
  home: string;
  expect: {
    ok: boolean;
    modality?: "visual" | "audio";
    rooms?: string[] | "all";
    actionsInclude?: ActionKey[];
    actionsExclude?: ActionKey[];
    severity?: Severity[];
    cooldownSec?: number;
  };
};

/** A short event spec: these fields are required, the rest of EventSpec has defaults. */
export type LogEvent = Pick<EventSpec, "room" | "ruleName" | "severity" | "modality" | "status"> &
  Partial<Omit<EventSpec, "ago" | "id" | "room" | "ruleName" | "severity" | "modality" | "status">> & { agoMin: number };
export type LogCase = {
  id: string;
  kind: "digest" | "ask";
  events: LogEvent[];
  windowHours?: number;
  question?: string;
  /** compactLog token budget for this case (exercises trimming without hundreds of events). */
  budget?: number;
  expect: { mention: string[][]; notMention: string[]; dontKnow: boolean; facts: string };
};

/** Every run's "now" (Sat 2026-11-21 18:00 UTC), so prompts and grades are repeatable. */
export const NOW_MS = Date.UTC(2026, 10, 21, 18, 0);

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export function logEvents(c: LogCase, now: number): EventDoc[] {
  return c.events.map((ev, i) =>
    eventFromSpec(now, {
      id: `${c.id}-${i}`,
      ago: ev.agoMin * 60_000,
      ruleId: ev.ruleId ?? slug(ev.ruleName),
      ruleName: ev.ruleName,
      ruleKind: ev.ruleKind ?? "builtin",
      severity: ev.severity,
      modality: ev.modality,
      room: ev.room,
      sourceName: ev.sourceName ?? `${ev.room} ${ev.modality === "audio" ? "mic" : "cam"}`,
      status: ev.status,
      cloud: ev.cloud ?? null,
      alertText: ev.alertText ?? null,
      ack: ev.ack ?? null,
      escalated: ev.escalated ?? false,
      unattended: ev.unattended ?? null,
      ...(ev.escalationResult ? { escalationResult: ev.escalationResult } : {}),
      ...(ev.escalationRecipients ? { escalationRecipients: ev.escalationRecipients } : {}),
    }),
  );
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === "string" && v.trim() !== "";

function checkAction(a: unknown, at: string, errs: string[]): void {
  if (a === "push" || a === "siren" || a === "escalate") return;
  if (typeof a === "string" && a.startsWith("sound:")) {
    const s = a.slice(6);
    if (!(BUILTIN_SOUNDS as readonly string[]).includes(s)) errs.push(`${at}: unknown sound "${s}"`);
    return;
  }
  errs.push(`${at}: unknown action ${JSON.stringify(a)}`);
}

export function validateRuleCase(c: unknown, homes: Map<string, Home>): string[] {
  if (!isObj(c)) return ["rule case is not an object"];
  const id = isStr(c.id) ? c.id : "?";
  const errs: string[] = [];
  const at = (f: string) => `${id}.${f}`;
  if (!isStr(c.id)) errs.push("rule case without id");
  if (!isStr(c.sentence)) errs.push(`${at("sentence")} missing`);
  if (!isStr(c.tag)) errs.push(`${at("tag")} missing`);
  const home = typeof c.home === "string" ? homes.get(c.home) : undefined;
  if (!home) errs.push(`${at("home")}: unknown home "${String(c.home)}"`);
  const e = c.expect;
  if (!isObj(e) || typeof e.ok !== "boolean") return [...errs, `${at("expect.ok")} must be a boolean`];
  if (e.modality !== undefined && e.modality !== "visual" && e.modality !== "audio") errs.push(`${at("expect.modality")} must be visual or audio`);
  if (e.rooms !== undefined && e.rooms !== "all") {
    if (!Array.isArray(e.rooms)) errs.push(`${at("expect.rooms")} must be a list or "all"`);
    else if (home) {
      const keys = new Set(home.sources.map((s) => roomKey(s.room)));
      for (const r of e.rooms) if (typeof r !== "string" || !keys.has(roomKey(r))) errs.push(`${at("expect.rooms")}: room "${String(r)}" is not in home ${home.id}`);
    }
  }
  for (const f of ["actionsInclude", "actionsExclude"] as const) {
    const list = e[f];
    if (list === undefined) continue;
    if (!Array.isArray(list)) errs.push(`${at(`expect.${f}`)} must be a list`);
    else list.forEach((a, i) => checkAction(a, at(`expect.${f}[${i}]`), errs));
  }
  if (e.severity !== undefined) {
    if (!Array.isArray(e.severity) || e.severity.length === 0) errs.push(`${at("expect.severity")} must be a non-empty list`);
    else for (const s of e.severity) if (!SEVERITIES.includes(s as Severity)) errs.push(`${at("expect.severity")}: unknown severity "${String(s)}"`);
  }
  if (e.cooldownSec !== undefined && (typeof e.cooldownSec !== "number" || e.cooldownSec < 0)) errs.push(`${at("expect.cooldownSec")} must be a number ≥ 0`);
  return errs;
}

const EVENT_STATUS = ["confirmed", "dismissed", "pending"];
/** P52/P60 outcomes (web/src/rules/model.ts EscalationResult). */
const ESCALATION_RESULTS = ["sent", "no-devices", "failed"];

export function validateLogCase(c: unknown): string[] {
  if (!isObj(c)) return ["log case is not an object"];
  const id = isStr(c.id) ? c.id : "?";
  const errs: string[] = [];
  const at = (f: string) => `${id}.${f}`;
  if (!isStr(c.id)) errs.push("log case without id");
  if (c.kind === "ask") {
    if (!isStr(c.question)) errs.push(`${at("question")} is required for ask`);
  } else if (c.kind === "digest") {
    if (typeof c.windowHours !== "number" || c.windowHours <= 0) errs.push(`${at("windowHours")} is required for digest`);
  } else errs.push(`${at("kind")} must be digest or ask`);
  if (!Array.isArray(c.events)) errs.push(`${at("events")} must be a list`);
  else
    c.events.forEach((ev, i) => {
      const p = at(`events[${i}]`);
      if (!isObj(ev)) return errs.push(`${p} is not an object`);
      if (!isStr(ev.room)) errs.push(`${p}.room missing`);
      if (typeof ev.agoMin !== "number" || ev.agoMin < 0) errs.push(`${p}.agoMin missing`);
      if (!isStr(ev.ruleName)) errs.push(`${p}.ruleName missing`);
      if (!SEVERITIES.includes(ev.severity as Severity)) errs.push(`${p}.severity invalid`);
      if (ev.modality !== "visual" && ev.modality !== "audio") errs.push(`${p}.modality invalid`);
      if (!EVENT_STATUS.includes(ev.status as string)) errs.push(`${p}.status invalid`);
      if (ev.escalationResult !== undefined && !ESCALATION_RESULTS.includes(ev.escalationResult as string)) errs.push(`${p}.escalationResult invalid`);
      if (ev.escalationRecipients !== undefined && (!isObj(ev.escalationRecipients) || !Object.values(ev.escalationRecipients).every((r) => ESCALATION_RESULTS.includes(r as string))))
        errs.push(`${p}.escalationRecipients must map ids to ${ESCALATION_RESULTS.join(" | ")}`);
    });
  const e = c.expect;
  if (!isObj(e)) return [...errs, `${at("expect")} missing`];
  if (!Array.isArray(e.mention) || !e.mention.every((g) => Array.isArray(g) && g.length > 0 && g.every(isStr))) errs.push(`${at("expect.mention")} must be a list of non-empty word lists`);
  if (!Array.isArray(e.notMention) || !e.notMention.every(isStr)) errs.push(`${at("expect.notMention")} must be a list of words`);
  if (typeof e.dontKnow !== "boolean") errs.push(`${at("expect.dontKnow")} must be a boolean`);
  if (!isStr(e.facts)) errs.push(`${at("expect.facts")} missing`);
  return errs;
}

function dupes(list: unknown[], what: string): string[] {
  const seen = new Set<string>();
  const errs: string[] = [];
  for (const c of list) {
    const id = isObj(c) && typeof c.id === "string" ? c.id : null;
    if (id === null) continue;
    if (seen.has(id)) errs.push(`duplicate ${what} id "${id}"`);
    seen.add(id);
  }
  return errs;
}

export function validateAll(rules: unknown[], logs: unknown[], homes: unknown[]): string[] {
  const map = new Map<string, Home>();
  for (const h of homes) if (isObj(h) && typeof h.id === "string" && Array.isArray(h.sources)) map.set(h.id, h as Home);
  return [
    ...dupes(homes, "home"),
    ...dupes(rules, "rule case"),
    ...dupes(logs, "log case"),
    ...rules.flatMap((c) => validateRuleCase(c, map)),
    ...logs.flatMap((c) => validateLogCase(c)),
  ];
}
