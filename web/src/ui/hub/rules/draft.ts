import { DEFAULT_COOLDOWN_SEC, MAX_LABEL, MAX_NAME, validateCooldown, validateCustomRule, type CustomRuleInput } from "../../../rules/model";

export type DraftField = "name" | "detect" | "sources" | "actions" | "cooldownSec";

export function newDraft(): CustomRuleInput {
  return {
    name: "",
    detect: "",
    modality: "visual",
    sources: "all",
    severity: "info",
    actions: [],
    cooldownSec: DEFAULT_COOLDOWN_SEC.info,
    confirmInCloud: false,
    enabled: true,
  };
}

/** A name suggested from the sentence: trimmed, first letter upper case, at most MAX_NAME. */
export function nameFromDetect(detect: string): string {
  const t = detect.trim().replace(/\s+/g, " ").slice(0, MAX_NAME);
  return t ? t[0].toUpperCase() + t.slice(1) : "";
}

/** P91: a short label: trimmed, spaces collapsed, first letter upper case, cut to MAX_LABEL with "…". */
export function labelFrom(text: string): string {
  const t = text.trim().replace(/\s+/g, " ");
  const cut = t.length <= MAX_LABEL ? t : `${t.slice(0, MAX_LABEL - 1).trimEnd()}…`;
  return cut ? cut[0].toUpperCase() + cut.slice(1) : "";
}

/** validateCustomRule's messages keyed by the field they start with. */
export function fieldErrors(input: CustomRuleInput): Partial<Record<DraftField, string>> {
  const out: Partial<Record<DraftField, string>> = {};
  for (const msg of validateCustomRule(input)) {
    const key = msg.split(/[\s[.]/)[0] as DraftField;
    if (["name", "detect", "sources", "actions", "cooldownSec"].includes(key) && !out[key]) out[key] = msg;
  }
  return out;
}

/** The cooldown error for a raw input value, or null. */
export function cooldownError(raw: string): string | null {
  const n = Number(raw);
  if (raw.trim() === "") return validateCooldown(NaN)[0];
  return validateCooldown(n)[0] ?? null;
}
