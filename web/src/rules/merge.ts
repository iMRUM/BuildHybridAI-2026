import { BUILTINS } from "./builtins";
import type { BuiltinOverride, BuiltinRule, CustomRule, Rule, Source } from "./model";

const OVERRIDABLE = ["enabled", "sources", "actions", "cooldownSec"] as const;

/** Built-in defaults merged field by field with their override docs, then custom rules by name. */
export function effectiveRules(overrides: Record<string, BuiltinOverride>, customs: CustomRule[]): Rule[] {
  const builtins = BUILTINS.map((def): BuiltinRule => {
    const o = overrides[def.id];
    if (!o) return def;
    const merged: BuiltinRule = { ...def };
    for (const k of OVERRIDABLE) if (o[k] !== undefined) (merged as Record<string, unknown>)[k] = o[k];
    return merged;
  });
  const sorted = [...customs].sort((a, b) => a.name.localeCompare(b.name));
  return [...builtins, ...sorted];
}

/** Enabled rules whose modality the source carries and whose source list includes it. */
export function rulesForSource(rules: Rule[], source: Source): Rule[] {
  return rules.filter(
    (r) =>
      r.enabled &&
      source.modalities.includes(r.modality === "visual" ? "video" : "audio") &&
      (r.sources === "all" || r.sources.includes(source.id)),
  );
}

/** Which fire built-in a fire match belongs to, given the room's presence. */
export function resolveFireRule(rules: Rule[], unattended: boolean): BuiltinRule | null {
  const want = unattended ? "unattended" : "attended";
  const r = rules.find((x) => x.kind === "builtin" && x.detectGroup === "fire" && x.condition === want);
  return r && r.enabled ? (r as BuiltinRule) : null;
}
