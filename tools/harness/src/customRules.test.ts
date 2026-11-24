import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { BUILTIN_IDS } from "../../../web/src/rules/builtins";
import { MAX_DETECT } from "../../../web/src/rules/model";
import { validateManifest } from "./manifest";
import { parseCustomRules } from "./customRules";

const repo = join(fileURLToPath(import.meta.url), "../../../..");
const real = JSON.parse(readFileSync(join(repo, "tools/harness/clips/custom-rules.json"), "utf8"));
const rule = (o: object) => ({ id: "x", name: "X", modality: "visual", detect: "Something happens", ...o });

describe("parseCustomRules", () => {
  it("accepts the real custom-rules.json as custom rules with defaults", () => {
    const { rules, errors } = parseCustomRules(real, BUILTIN_IDS);
    expect(errors).toEqual([]);
    expect(rules.length).toBeGreaterThanOrEqual(6);
    expect(rules[0]).toMatchObject({ kind: "custom", sources: "all", actions: [], enabled: true, confirmInCloud: false });
  });

  it("rejects an id that clashes with a built-in", () => {
    const { rules, errors } = parseCustomRules({ rules: [rule({ id: "smoke-alarm" })] }, BUILTIN_IDS);
    expect(rules).toEqual([]);
    expect(errors[0]).toMatch(/smoke-alarm.*built-in/);
  });

  it("rejects duplicates, a bad modality, an empty or too long detect", () => {
    const { rules, errors } = parseCustomRules(
      { rules: [rule({}), rule({}), rule({ id: "m", modality: "smell" }), rule({ id: "e", detect: " " }), rule({ id: "l", detect: "a".repeat(MAX_DETECT + 1) })] },
      BUILTIN_IDS,
    );
    expect(rules.map((r) => r.id)).toEqual(["x"]);
    expect(errors).toHaveLength(4);
  });

  it("rejects a file that is not {rules: [...]}", () => {
    expect(parseCustomRules([], BUILTIN_IDS).errors).toEqual(['custom rules must be {"rules": [...]}']);
  });

  it("lets the manifest use custom ids, and still rejects unknown ones", () => {
    const { rules } = parseCustomRules(real, BUILTIN_IDS);
    const known = [...BUILTIN_IDS, ...rules.map((r) => r.id)];
    const clip = { id: "t", file: "t.jpg", modality: "visual", labels: { "turtle-hatched": true }, room: "Beach" };
    expect(validateManifest({ clips: [clip] }, known).errors).toEqual([]);
    expect(validateManifest({ clips: [{ ...clip, labels: { "turtle-hatchd": true } }] }, known).errors[0]).toMatch(/unknown rule/);
  });
});
