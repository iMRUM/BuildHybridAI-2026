// P70: the live outdoor clip set (tools/harness/liveclips) is loaded beside P53's custom rules and the main manifest.
// liveclips/custom-rules.json adds rules; liveclips/manifest.json (committed, cleared clips) and
// liveclips/manifest.local.json (gitignored, scored-only clips) add clips. A missing part is passed as null.
import type { CustomRule } from "../../../web/src/rules/model";
import { parseCustomRules } from "./customRules";

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

export function mergeCustomRules(
  base: unknown,
  live: unknown | null,
  builtinIds: readonly string[],
): { rules: CustomRule[]; errors: string[] } {
  const a = parseCustomRules(base, builtinIds);
  if (live === null) return a;
  const b = parseCustomRules(live, builtinIds);
  const have = new Set(a.rules.map((r) => r.id));
  const errors = [...a.errors, ...b.errors];
  const rules = [...a.rules];
  for (const r of b.rules) {
    if (have.has(r.id)) errors.push(`custom rule ${r.id}: defined in both clips/ and liveclips/ custom-rules.json`);
    else rules.push(r);
  }
  return { rules, errors };
}

export function mergeManifests(parts: (unknown | null)[]): { clips: unknown[]; errors: string[] } {
  const clips: unknown[] = [];
  const errors: string[] = [];
  const seen = new Set<string>();
  parts.forEach((p, i) => {
    if (p === null) return;
    if (!isObj(p) || !Array.isArray(p.clips)) return void errors.push(`manifest #${i} must be {"clips": [...]}`);
    for (const c of p.clips) {
      const id = isObj(c) && typeof c.id === "string" ? c.id : null;
      if (id !== null && seen.has(id)) {
        errors.push(`${id}: in more than one manifest`);
        continue;
      }
      if (id !== null) seen.add(id);
      clips.push(c);
    }
  });
  return { clips, errors };
}
