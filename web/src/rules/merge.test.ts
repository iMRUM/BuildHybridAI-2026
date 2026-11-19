import { describe, expect, it } from "vitest";
import { BUILTINS } from "./builtins";
import { effectiveRules, resolveFireRule, rulesForSource } from "./merge";
import type { CustomRule, Rule, Source } from "./model";

const custom = (id: string, name: string, extra: Partial<CustomRule> = {}): CustomRule => ({
  id,
  kind: "custom",
  name,
  modality: "visual",
  detect: "A cat on the counter",
  sources: "all",
  severity: "info",
  actions: [{ type: "sound", sound: "bark", on: "detecting" }],
  cooldownSec: 30,
  confirmInCloud: false,
  enabled: true,
  ...extra,
});

const find = (rules: Rule[], id: string) => rules.find((r) => r.id === id)!;

describe("effectiveRules", () => {
  it("returns the built-in defaults when nothing is overridden", () => {
    expect(effectiveRules({}, [])).toEqual(BUILTINS);
  });

  it("changes only the overridden field", () => {
    const rules = effectiveRules({ "baby-crying": { kind: "builtin", enabled: false } }, []);
    const def = BUILTINS.find((b) => b.id === "baby-crying")!;
    expect(find(rules, "baby-crying")).toEqual({ ...def, enabled: false });
  });

  it("keeps customised actions when enabled is also overridden", () => {
    const rules = effectiveRules(
      { "baby-crying": { kind: "builtin", actions: [{ type: "siren" }], enabled: false } },
      [],
    );
    expect(find(rules, "baby-crying")).toMatchObject({ actions: [{ type: "siren" }], enabled: false, cooldownSec: 300 });
  });

  it("ignores overrides for unknown ids", () => {
    expect(effectiveRules({ nope: { kind: "builtin", enabled: false } }, [])).toEqual(BUILTINS);
  });

  it("appends custom rules after built-ins, sorted by name", () => {
    const rules = effectiveRules({}, [custom("b", "Zebra"), custom("a", "Cat")]);
    expect(rules.slice(7).map((r) => r.name)).toEqual(["Cat", "Zebra"]);
    expect(rules).toHaveLength(9);
  });
});

const cam = (id: string, modalities: Source["modalities"]): Source => ({
  id,
  name: id,
  room: "Kitchen",
  kind: "local",
  modalities,
});

describe("rulesForSource", () => {
  const rules = effectiveRules({ "call-for-help": { kind: "builtin", enabled: false } }, [
    custom("only-a", "Cat", { sources: ["camA"] }),
    custom("off", "Off", { enabled: false }),
  ]);

  it("gives a video-only source no audio rules", () => {
    const got = rulesForSource(rules, cam("camA", ["video"]));
    expect(got.every((r) => r.modality === "visual")).toBe(true);
    expect(got.map((r) => r.id)).toContain("unattended-fire");
  });

  it("gives an audio-only source only enabled audio rules", () => {
    const got = rulesForSource(rules, cam("mic", ["audio"])).map((r) => r.id);
    expect(got).toEqual(["smoke-alarm", "baby-crying", "glass-breaking"]);
  });

  it("applies a source-limited rule only to its sources", () => {
    expect(rulesForSource(rules, cam("camA", ["video"])).map((r) => r.id)).toContain("only-a");
    expect(rulesForSource(rules, cam("camB", ["video"])).map((r) => r.id)).not.toContain("only-a");
  });

  it("skips disabled rules", () => {
    expect(rulesForSource(rules, cam("camA", ["video"])).map((r) => r.id)).not.toContain("off");
  });
});

describe("resolveFireRule", () => {
  it("picks unattended-fire when the room is unattended", () => {
    expect(resolveFireRule(effectiveRules({}, []), true)?.id).toBe("unattended-fire");
  });

  it("picks fire-attended when someone is in the room", () => {
    expect(resolveFireRule(effectiveRules({}, []), false)?.id).toBe("fire-attended");
  });

  it("returns null when the matching fire rule is disabled", () => {
    const rules = effectiveRules({ "unattended-fire": { kind: "builtin", enabled: false } }, []);
    expect(resolveFireRule(rules, true)).toBeNull();
  });
});
