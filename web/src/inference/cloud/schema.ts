// Response schemas for the cloud verifier and a strict parser for model replies.
import { Schema, type ObjectSchema } from "firebase/ai";
import { boxSchemaItem, capBoxes, parseBoxes } from "./boxes";
import { MAX_ALERT_CHARS } from "./prompts";
import type { ParsedVerdict } from "./types";

const MAX_NOTE = 300;

const verdictProps = () => ({
  match: Schema.boolean(),
  confidence: Schema.number({ minimum: 0, maximum: 1 }),
  alertText: Schema.string(),
  note: Schema.string(),
});

/** `boxes` (P72): also ask for rule and people boxes on the last frame. Off = today's schema. */
export function visualSchema(opts: { boxes?: boolean } = {}): ObjectSchema {
  if (!opts.boxes) return Schema.object({ properties: verdictProps() });
  const boxes = () => Schema.array({ items: boxSchemaItem() });
  return Schema.object({ properties: { ...verdictProps(), boxes: boxes(), people: boxes() } });
}

/** `source` (prompt v6+): the model names the sound source before the per-rule verdicts. */
export function audioSchema(ruleIds: string[], opts: { source?: boolean } = {}): ObjectSchema {
  const results = Schema.array({
    items: Schema.object({ properties: { ruleId: Schema.enumString({ enum: ruleIds }), ...verdictProps() } }),
  });
  if (!opts.source) return Schema.object({ properties: { results } });
  return Schema.object({ properties: { source: Schema.string(), results }, propertyOrdering: ["source", "results"] });
}

/** Prompt v8 (P69): the sound sources heard, before any built-in verdicts; no `results` when no rule is asked. */
export function soundsSchema(ruleIds: string[]): ObjectSchema {
  const sounds = Schema.string();
  if (ruleIds.length === 0) return Schema.object({ properties: { sounds } });
  const { results } = audioSchema(ruleIds).properties;
  return Schema.object({ properties: { sounds, results }, propertyOrdering: ["sounds", "results"] });
}

/** The "sounds" field of a v8 audio reply, or null when it is missing or empty. */
export function parseSounds(text: string): string | null {
  const json = tryJson(text);
  if (!isObj(json) || typeof json.sounds !== "string" || !json.sounds.trim()) return null;
  return json.sounds.trim().slice(0, MAX_NOTE);
}

const isObj =(v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function tryJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function toVerdict(o: unknown, ruleId: string): ParsedVerdict | null {
  if (!isObj(o)) return null;
  const { match, confidence, alertText, note } = o;
  if (typeof match !== "boolean" || typeof confidence !== "number" || !Number.isFinite(confidence)) return null;
  const text = typeof alertText === "string" ? alertText.trim() : "";
  return {
    ruleId,
    match,
    confidence: Math.min(1, Math.max(0, confidence)),
    alertText: match ? text.slice(0, MAX_ALERT_CHARS) : "",
    note: typeof note === "string" ? note.trim().slice(0, MAX_NOTE) : "",
  };
}

export function parseVisual(text: string, ruleId: string, opts: { boxes?: boolean } = {}): ParsedVerdict | null {
  const json = tryJson(text);
  const v = toVerdict(json, ruleId);
  if (!v || !opts.boxes || !isObj(json)) return v;
  // A "no" never draws a rule box, whatever the model returned (P72 review).
  const ruleBoxes = v.match ? parseBoxes(json.boxes, "rule", ruleId) : [];
  return { ...v, boxes: capBoxes([...ruleBoxes, ...parseBoxes(json.people, "person")]) };
}

/** By rule id: unknown ids are ignored, the first duplicate wins, missing rules are absent. */
export function parseAudio(text: string, ruleIds: string[]): Map<string, ParsedVerdict> {
  const out = new Map<string, ParsedVerdict>();
  const json = tryJson(text);
  if (!isObj(json) || !Array.isArray(json.results)) return out;
  for (const item of json.results) {
    if (!isObj(item) || typeof item.ruleId !== "string") continue;
    if (!ruleIds.includes(item.ruleId) || out.has(item.ruleId)) continue;
    const v = toVerdict(item, item.ruleId);
    if (v) out.set(item.ruleId, v);
  }
  return out;
}
