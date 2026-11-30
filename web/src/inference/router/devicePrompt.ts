// Batched on-device check (spec §5.3): every active visual rule on a camera becomes one
// numbered question in a single Nano prompt per frame. P02 lessons: define confidence as
// P(yes), and ask about people once at top level. Live test 2026-11-18 (fire-unattended.mp4,
// 4 empty-room frames): a yes/no "personPresent" said true on 3 of 4; a strict people
// count after the answers said 0 on all 4. personPresent = peopleVisible > 0.
//
// P72: a box variant of the prompt and schema exists for cloud-vision mode only. Nano never
// gets it (spike 2026-11-23: Nano's boxes were off target), so DEVICE_JSON_SCHEMA has no boxes.
import { Schema, type ObjectSchema } from "firebase/ai";
import { boxSchemaItem, capBoxes, parseBoxes, type Box } from "../cloud/boxes";
import { FIRE_DETECT } from "../../rules/builtins";
import type { Rule } from "../../rules/model";

export const DEVICE_PROMPT_VERSION = 2;
export const DEVICE_THRESHOLD = 0.5;
const MAX_NOTE = 120;

export type Question = { q: number; text: string; ruleIds: string[]; group: "fire" | null };
export type DeviceAnswer = { q: number; match: boolean; confidence: number; note: string };
/** `boxes` only when the reply was parsed with the box option (cloud vision, P72). */
export type ParsedDevice = { personPresent: boolean; answers: Map<number, DeviceAnswer>; boxes?: Box[] };

const groupOf = (r: Rule): "fire" | null => (r.kind === "builtin" && r.detectGroup === "fire" ? "fire" : null);

/** Fire rules collapse into one question (asked first); other rules keep input order. */
export function buildQuestions(visualRules: Rule[]): Question[] {
  const fire = visualRules.filter((r) => groupOf(r) === "fire");
  const rest = visualRules.filter((r) => groupOf(r) === null);
  const out: Omit<Question, "q">[] = [];
  if (fire.length > 0) out.push({ text: FIRE_DETECT, ruleIds: fire.map((r) => r.id), group: "fire" });
  for (const r of rest) out.push({ text: r.detect, ruleIds: [r.id], group: null });
  return out.map((x, i) => ({ q: i + 1, ...x }));
}

const BOX_LINES = [
  "Also add boxes on the frame. Each box is {\"label\": \"<1-2 words>\", \"box_2d\": [ymin, xmin, ymax, xmax]} with integers from 0 to 1000 relative to the image height and width.",
  "Each answer gets `boxes`: one box around each thing that makes it true; [] when it is false.",
  "`people` has one box per real human being you count in `peopleVisible`; [] when there is none.",
  'Answer with JSON only: {"answers": [{"q": <question number>, "match": true|false, "confidence": 0..1, "note": "...", "boxes": [...]}], "peopleVisible": <count>, "people": [...]}, one answer per question.',
];

export function buildDevicePrompt(questions: Question[], opts: { boxes?: boolean } = {}): string {
  const list = questions.length > 0 ? questions.map((x) => `${x.q}. ${x.text}`).join("\n") : "(none)";
  const lines = [
    "You are a home-safety camera checker. Look at the attached camera frame.",
    "For each numbered question, decide whether it is true for this frame.",
    "`confidence` is the probability (0 to 1) that the answer is yes.",
    "`note` says what you see, in at most 12 words.",
    "",
    "Questions:",
    list,
    "",
    "Then count `peopleVisible`: the number of real human beings whose body, face, arms or legs you can actually see in the frame. Fire, smoke, furniture, decorations, pictures and shadows are not people. If you see no human body, it is 0.",
    'Answer with JSON only: {"answers": [{"q": <question number>, "match": true|false, "confidence": 0..1, "note": "..."}], "peopleVisible": <count>}, one answer per question.',
  ];
  return (opts.boxes ? [...lines.slice(0, -1), ...BOX_LINES] : lines).join("\n");
}

export const DEVICE_JSON_SCHEMA: object = {
  type: "object",
  properties: {
    answers: {
      type: "array",
      items: {
        type: "object",
        properties: {
          q: { type: "integer" },
          match: { type: "boolean" },
          confidence: { type: "number", minimum: 0, maximum: 1 },
          note: { type: "string" },
        },
        required: ["q", "match", "confidence", "note"],
        additionalProperties: false,
      },
    },
    peopleVisible: { type: "integer", minimum: 0 },
  },
  required: ["answers", "peopleVisible"],
  additionalProperties: false,
};

/**
 * P101: Nano's constraint with the answer count pinned to the camera's question count.
 * Without it Nano sometimes ends the list early (a 3-question camera answered q1 only),
 * and the check is recorded as failed. Chrome enforces minItems/maxItems (tested 2026-11-30).
 * No count (or < 1): the uncounted DEVICE_JSON_SCHEMA itself.
 */
export function deviceJsonSchema(n?: number): object {
  if (!n || n < 1) return DEVICE_JSON_SCHEMA;
  const s = structuredClone(DEVICE_JSON_SCHEMA) as {
    properties: { answers: { minItems?: number; maxItems?: number; items: { properties: { q: unknown } } } };
  };
  s.properties.answers.minItems = n;
  s.properties.answers.maxItems = n;
  s.properties.answers.items.properties.q = { type: "integer", minimum: 1, maximum: n };
  return s;
}

/** The same shape for the cloud model (cloud vision mode); `boxes` adds the P72 box fields. */
export function deviceCloudSchema(opts: { boxes?: boolean } = {}): ObjectSchema {
  const boxes = () => Schema.array({ items: boxSchemaItem() });
  return Schema.object({
    properties: {
      answers: Schema.array({
        items: Schema.object({
          properties: {
            q: Schema.integer(),
            match: Schema.boolean(),
            confidence: Schema.number({ minimum: 0, maximum: 1 }),
            note: Schema.string(),
            ...(opts.boxes ? { boxes: boxes() } : {}),
          },
        }),
      }),
      peopleVisible: Schema.integer({ minimum: 0 }),
      ...(opts.boxes ? { people: boxes() } : {}),
    },
  });
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

export function parseDeviceReply(
  text: string,
  questions: Question[],
  opts: { boxes?: boolean } = {},
): { ok: true; value: ParsedDevice; unanswered: number[] } | { ok: false; message: string } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, message: "reply is not JSON" };
  }
  if (!isObj(raw)) return { ok: false, message: "reply is not an object" };
  const people = raw.peopleVisible;
  if (typeof people !== "number" || !Number.isInteger(people) || people < 0)
    return { ok: false, message: "peopleVisible missing" };
  if (!Array.isArray(raw.answers)) return { ok: false, message: "answers is not a list" };
  const valid = new Set(questions.map((x) => x.q));
  type Item = Record<string, unknown> & { q: number; match: boolean; confidence: number };
  const wellFormed = (raw.answers as unknown[]).filter(
    (a): a is Item => isObj(a) && typeof a.q === "number" && typeof a.match === "boolean" && typeof a.confidence === "number",
  );
  const read = (pairs: [number, Item][]) => {
    const answers = new Map<number, DeviceAnswer>();
    const ruleBoxes: Box[] = [];
    for (const [q, a] of pairs) {
      if (!valid.has(q) || answers.has(q)) continue;
      const confidence = Number.isFinite(a.confidence) ? Math.min(1, Math.max(0, a.confidence)) : 0;
      const note = typeof a.note === "string" ? a.note.slice(0, MAX_NOTE) : "";
      const answer = { q, match: a.match, confidence, note };
      answers.set(q, answer);
      // Only an answer the router counts as a match draws a rule box (P72 review).
      if (opts.boxes && isDeviceMatch(answer)) ruleBoxes.push(...parseBoxes(a.boxes, "rule", questions.find((x) => x.q === q)?.ruleIds[0]));
    }
    return { answers, ruleBoxes };
  };
  let { answers, ruleBoxes } = read(wellFormed.map((a) => [a.q, a]));
  // P101: one answer per question but a repeated q (Nano wrote q1 twice, no q3): the prompt
  // numbers questions in order, so read the answers by position instead. Only when nothing was
  // dropped and every unique, valid label already sits at its own position: otherwise position
  // could move a labelled match (fire) onto another question (review).
  const counts = new Map<number, number>();
  for (const a of wellFormed) counts.set(a.q, (counts.get(a.q) ?? 0) + 1);
  const labelsAgree = wellFormed.every((a, i) => counts.get(a.q) !== 1 || !valid.has(a.q) || a.q === questions[i].q);
  if (raw.answers.length === questions.length && wellFormed.length === questions.length && answers.size < questions.length && labelsAgree)
    ({ answers, ruleBoxes } = read(wellFormed.map((a, i) => [questions[i].q, a])));
  const unanswered = questions.map((x) => x.q).filter((q) => !answers.has(q));
  const value: ParsedDevice = { personPresent: people > 0, answers };
  if (opts.boxes) value.boxes = capBoxes([...ruleBoxes, ...parseBoxes(raw.people, "person")]);
  return { ok: true, value, unanswered };
}

export function isDeviceMatch(a: DeviceAnswer | undefined): boolean {
  return !!a && a.match && a.confidence >= DEVICE_THRESHOLD;
}
