export type Rule = { id: number; text: string };

export const RULES: Rule[] = [
  { id: 1, text: "There is fire, flames or smoke in the image." },
  { id: 2, text: "A person is present in the image." },
  { id: 3, text: "A cat is on a kitchen counter." },
];

export function buildPrompt(rules: Rule[] = RULES): string {
  const list = rules.map((r) => `${r.id}. ${r.text}`).join("\n");
  return [
    "You are a home-safety camera checker. Look at the attached camera frame.",
    "For each numbered rule below, decide whether the rule matches the frame.",
    "",
    list,
    "",
    "Answer with a JSON array only, one object per rule, in rule order:",
    '{"ruleId": <rule number>, "match": true|false, "confidence": 0..1, "personPresent": true|false, "note": "<at most 12 words>"}',
    "personPresent is whether any person is visible in the frame, the same in every object.",
  ].join("\n");
}

export const RESPONSE_SCHEMA = {
  type: "array",
  items: {
    type: "object",
    properties: {
      ruleId: { type: "integer" },
      match: { type: "boolean" },
      confidence: { type: "number", minimum: 0, maximum: 1 },
      personPresent: { type: "boolean" },
      note: { type: "string" },
    },
    required: ["ruleId", "match", "confidence", "personPresent", "note"],
    additionalProperties: false,
  },
};
