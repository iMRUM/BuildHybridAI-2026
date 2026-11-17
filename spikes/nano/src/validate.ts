export type RuleResult = {
  ruleId: number;
  match: boolean;
  confidence: number;
  personPresent: boolean;
  note: string;
};

export type Validation = { ok: true; results: RuleResult[] } | { ok: false; reason: string };

function stripFence(text: string): string {
  const m = text.trim().match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return m ? m[1] : text.trim();
}

function checkItem(x: unknown, i: number): string | null {
  if (typeof x !== "object" || x === null) return `item ${i} is not an object`;
  const o = x as Record<string, unknown>;
  if (!Number.isInteger(o.ruleId)) return `item ${i}: ruleId not an integer`;
  if (typeof o.match !== "boolean") return `item ${i}: match not boolean`;
  if (typeof o.confidence !== "number" || o.confidence < 0 || o.confidence > 1)
    return `item ${i}: confidence not in 0..1`;
  if (typeof o.personPresent !== "boolean") return `item ${i}: personPresent not boolean`;
  if (typeof o.note !== "string") return `item ${i}: note not a string`;
  return null;
}

export function validateResponse(text: string, ruleIds: number[]): Validation {
  let data: unknown;
  try {
    data = JSON.parse(stripFence(text));
  } catch {
    return { ok: false, reason: "not valid JSON" };
  }
  if (!Array.isArray(data)) return { ok: false, reason: "JSON is not an array" };
  for (let i = 0; i < data.length; i++) {
    const err = checkItem(data[i], i);
    if (err) return { ok: false, reason: err };
  }
  const results = data as RuleResult[];
  const seen = new Set<number>();
  for (const r of results) {
    if (!ruleIds.includes(r.ruleId)) return { ok: false, reason: `unexpected ruleId ${r.ruleId}` };
    if (seen.has(r.ruleId)) return { ok: false, reason: `duplicate ruleId ${r.ruleId}` };
    seen.add(r.ruleId);
  }
  const missing = ruleIds.filter((id) => !seen.has(id));
  if (missing.length) return { ok: false, reason: `missing ruleId ${missing.join(", ")}` };
  return { ok: true, results };
}
