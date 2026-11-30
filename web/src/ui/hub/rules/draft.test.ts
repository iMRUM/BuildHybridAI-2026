import { describe, expect, it } from "vitest";
import { fieldErrors, nameFromDetect, newDraft } from "./draft";

describe("draft helpers", () => {
  it("newDraft has the spec defaults", () => {
    expect(newDraft()).toEqual({
      name: "",
      detect: "",
      modality: "visual",
      sources: "all",
      severity: "info",
      actions: [],
      cooldownSec: 1800,
      confirmInCloud: false,
      enabled: true,
    });
  });

  it("nameFromDetect trims and capitalises", () => {
    expect(nameFromDetect("  a cat on the kitchen counter ")).toBe("A cat on the kitchen counter");
  });

  it("nameFromDetect keeps at most 60 characters", () => {
    expect(nameFromDetect("x".repeat(80))).toHaveLength(60);
  });

  it("fieldErrors maps validation errors to fields", () => {
    const e = fieldErrors({ ...newDraft(), cooldownSec: -1 });
    expect(Object.keys(e).sort()).toEqual(["cooldownSec", "detect", "name"]);
    expect(e.cooldownSec).toMatch(/whole number/);
  });

  it("fieldErrors maps bad actions to actions", () => {
    const e = fieldErrors({ ...newDraft(), name: "n", detect: "d", actions: [{ type: "sound", sound: "", on: "hub" }] });
    expect(Object.keys(e)).toEqual(["actions"]);
  });
});
