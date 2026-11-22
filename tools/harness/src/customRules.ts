// Custom rules the harness scores (P53): tools/harness/clips/custom-rules.json, {"rules": [{id, name, modality, detect}]}.
// Each becomes the app's CustomRule, as a user would create it; fields the verifier ignores get plain defaults.
import { MAX_DETECT, type CustomRule } from "../../../web/src/rules/model";

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

export function parseCustomRules(json: unknown, builtinIds: readonly string[]): { rules: CustomRule[]; errors: string[] } {
  if (!isObj(json) || !Array.isArray(json.rules)) return { rules: [], errors: ['custom rules must be {"rules": [...]}'] };
  const rules: CustomRule[] = [];
  const errors: string[] = [];
  const seen = new Set<string>();
  json.rules.forEach((r, i) => {
    const id = isObj(r) && typeof r.id === "string" ? r.id.trim() : "";
    const err = (m: string) => errors.push(`custom rule ${id || `#${i}`}: ${m}`);
    if (!isObj(r) || !id) return err("missing id");
    if (builtinIds.includes(id)) return err(`"${id}" is a built-in rule id`);
    if (seen.has(id)) return err("duplicate id");
    if (r.modality !== "visual" && r.modality !== "audio") return err("modality must be visual or audio");
    const detect = typeof r.detect === "string" ? r.detect.trim() : "";
    if (!detect) return err("detect is empty");
    if (detect.length > MAX_DETECT) return err(`detect is longer than ${MAX_DETECT} characters`);
    seen.add(id);
    rules.push({
      id,
      kind: "custom",
      name: typeof r.name === "string" && r.name ? r.name : id,
      modality: r.modality,
      detect,
      sources: "all",
      severity: "info",
      actions: [],
      cooldownSec: 30,
      confirmInCloud: false,
      enabled: true,
    });
  });
  return { rules, errors };
}
