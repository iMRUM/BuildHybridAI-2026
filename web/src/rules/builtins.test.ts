import { describe, expect, it } from "vitest";
import { BUILTINS, BUILTIN_IDS, FIRE_DETECT, isBuiltinId } from "./builtins";
import { validateActions } from "./model";

const byId = (id: string) => {
  const r = BUILTINS.find((b) => b.id === id);
  if (!r) throw new Error(`missing ${id}`);
  return r;
};

describe("built-in short labels (P91)", () => {
  it("each built-in has its hand-written label", () => {
    expect(Object.fromEntries(BUILTINS.map((b) => [b.id, b.label]))).toEqual({
      "unattended-fire": "Unattended fire",
      "fire-attended": "Fire, people present",
      "person-fallen": "Person fallen",
      "stove-left-on": "Stove left on",
      "smoke-alarm": "Smoke alarm",
      "baby-crying": "Baby crying",
      "glass-breaking": "Glass breaking",
      "call-for-help": "Call for help",
    });
  });
});

describe("built-in rules", () => {
  it("are the 8 rules from the spec, in order", () => {
    expect(BUILTIN_IDS).toEqual([
      "unattended-fire",
      "fire-attended",
      "person-fallen",
      "stove-left-on",
      "smoke-alarm",
      "baby-crying",
      "glass-breaking",
      "call-for-help",
    ]);
  });

  it.each(BUILTINS.map((b) => [b.id, b]))("%s is a well-formed built-in", (_id, b) => {
    expect(b.kind).toBe("builtin");
    expect(b.promptVersion).toBe(1);
    expect(b.sources).toBe("all");
    expect(b.detect.length).toBeGreaterThan(20);
    expect(validateActions(b.actions)).toEqual([]);
  });

  it.each([
    ["unattended-fire", "visual", "critical", true, 300, [{ type: "push" }, { type: "siren" }, { type: "escalate" }]],
    ["fire-attended", "visual", "warning", true, 900, [{ type: "push" }]],
    ["person-fallen", "visual", "critical", true, 300, [{ type: "push" }, { type: "escalate" }]],
    ["smoke-alarm", "audio", "critical", true, 300, [{ type: "push" }]],
    ["baby-crying", "audio", "warning", true, 300, [{ type: "push" }]],
    ["glass-breaking", "audio", "warning", true, 120, [{ type: "push" }]],
    ["call-for-help", "audio", "critical", true, 120, [{ type: "push" }, { type: "escalate" }]],
  ])("%s has the spec's defaults", (id, modality, severity, confirmInCloud, cooldownSec, actions) => {
    const r = byId(id as string);
    expect(r.modality).toBe(modality);
    expect(r.severity).toBe(severity);
    expect(r.confirmInCloud).toBe(confirmInCloud);
    expect(r.cooldownSec).toBe(cooldownSec);
    expect(r.actions).toEqual(actions);
  });

  it("splits fire into unattended and attended over one shared prompt", () => {
    expect(byId("unattended-fire")).toMatchObject({ detectGroup: "fire", condition: "unattended", detect: FIRE_DETECT });
    expect(byId("fire-attended")).toMatchObject({ detectGroup: "fire", condition: "attended", detect: FIRE_DETECT });
    expect(FIRE_DETECT).toContain("including a candle");
  });

  it("gives person-fallen a 30 s stillness window", () => {
    expect(byId("person-fallen").stillForSec).toBe(30);
  });

  it("ships the three rules that missed their harness bar disabled (glass-breaking, call-for-help, stove-left-on)", () => {
    const off = BUILTINS.filter((b) => !b.enabled).map((b) => b.id);
    expect(off).toEqual(["stove-left-on", "glass-breaking", "call-for-help"]);
  });

  it("recognises only exact built-in ids", () => {
    expect(isBuiltinId("smoke-alarm")).toBe(true);
    expect(isBuiltinId("unattended_fire")).toBe(false);
  });
});
