import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { BUILTIN_IDS } from "../../../web/src/rules/builtins";
import { mergeCustomRules, mergeManifests } from "./liveSet";
import { validateManifest } from "./manifest";

const repo = join(fileURLToPath(import.meta.url), "../../../..");
const read = (p: string) => JSON.parse(readFileSync(join(repo, p), "utf8"));
const rule = (id: string) => ({ id, name: id, modality: "visual", detect: "Something happens" });

describe("mergeCustomRules (P70)", () => {
  it("merges the P53 and live rule files", () => {
    const { rules, errors } = mergeCustomRules(read("tools/harness/clips/custom-rules.json"),
      read("tools/harness/liveclips/custom-rules.json"), BUILTIN_IDS);
    expect(errors).toEqual([]);
    expect(rules.map((r) => r.id)).toContain("turtle-hatched");
    expect(rules.map((r) => r.id)).toContain("bird-on-nest");
  });

  it("an id in both files is an error", () => {
    const { rules, errors } = mergeCustomRules({ rules: [rule("a")] }, { rules: [rule("a"), rule("b")] }, BUILTIN_IDS);
    expect(rules.map((r) => r.id)).toEqual(["a", "b"]);
    expect(errors.join()).toMatch(/a.*both/);
  });

  it("a missing live file is fine", () => {
    expect(mergeCustomRules({ rules: [rule("a")] }, null, BUILTIN_IDS).errors).toEqual([]);
  });
});

describe("mergeManifests (P70)", () => {
  it("appends clips and skips missing parts", () => {
    const { clips, errors } = mergeManifests([{ clips: [{ id: "a" }] }, null, { clips: [{ id: "b" }] }]);
    expect(errors).toEqual([]);
    expect(clips).toEqual([{ id: "a" }, { id: "b" }]);
  });

  it("a duplicate id across manifests is an error and is kept once", () => {
    const { clips, errors } = mergeManifests([{ clips: [{ id: "a" }] }, { clips: [{ id: "a" }] }]);
    expect(clips).toHaveLength(1);
    expect(errors.join()).toMatch(/a.*more than one manifest/);
  });

  it("a part that is not a manifest is an error", () => {
    expect(mergeManifests([{ nope: 1 }]).errors).toHaveLength(1);
  });
});

describe("committed live clips (P70)", () => {
  const live = read("tools/harness/liveclips/manifest.json");
  const rules = mergeCustomRules(read("tools/harness/clips/custom-rules.json"),
    read("tools/harness/liveclips/custom-rules.json"), BUILTIN_IDS).rules;
  const checked = validateManifest(live, [...BUILTIN_IDS, ...rules.map((r) => r.id)]);

  it("validates", () => expect(checked.errors).toEqual([]));

  it("every committed file exists, lives in liveclips (not local/) and is in liveclips/LICENSES.md", () => {
    const lic = readFileSync(join(repo, "tools/harness/liveclips/LICENSES.md"), "utf8");
    for (const c of checked.clips) {
      expect(c.file.startsWith("tools/harness/liveclips/") && !c.file.includes("/local/"), c.file).toBe(true);
      expect(existsSync(join(repo, c.file)), c.file).toBe(true);
      expect(lic.includes("`" + c.file.replace("tools/harness/liveclips/", "") + "`"), c.file).toBe(true);
    }
  });

  it("LICENSES.md lists no scored-only source", () => {
    const lic = readFileSync(join(repo, "tools/harness/liveclips/LICENSES.md"), "utf8");
    expect(lic).not.toMatch(/\| scored-only \|/);
  });
});
