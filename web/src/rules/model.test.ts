import { describe, expect, it } from "vitest";
import { MAX_LABEL, roomKey, ruleLabel, validateActions, validateCustomRule } from "./model";

describe("roomKey", () => {
  it("trims, lowercases and joins words with dashes", () => {
    expect(roomKey("  Living   Room ")).toBe("living-room");
    expect(roomKey("Kitchen")).toBe("kitchen");
  });

  it("never produces an invalid Firestore document id", () => {
    expect(roomKey("Garage/Workshop")).toBe("garage-workshop");
    expect(roomKey("a//b")).toBe("a--b");
    expect(roomKey(".")).toBe("room-.");
    expect(roomKey("..")).toBe("room-..");
    expect(roomKey("__x__")).toBe("room-__x__");
    expect(roomKey("   ")).toBe("room");
  });
});

describe("validateActions", () => {
  it("accepts a speak action", () => {
    expect(validateActions([{ type: "speak", text: "Off the counter!", on: "detecting" }])).toEqual([]);
  });
  it.each([
    [{ type: "speak", text: "", on: "hub" }],
    [{ type: "speak", text: "   ", on: "hub" }],
    [{ type: "speak", text: "x".repeat(121), on: "hub" }],
    [{ type: "speak", text: "Hi", on: "phone" }],
    [{ type: "speak", text: "Hi", on: "hub", x: 1 }],
  ])("rejects bad speak %j", (a) => {
    expect(validateActions([a]).length).toBeGreaterThan(0);
  });

  it("accepts push and a sound on the detecting device", () => {
    expect(validateActions([{ type: "push" }, { type: "sound", sound: "bark", on: "detecting" }])).toEqual([]);
  });

  it.each([
    ["not an array", { type: "push" }],
    ["7 actions", Array.from({ length: 7 }, () => ({ type: "push" }))],
    ["an unknown sound target", [{ type: "sound", sound: "bark", on: "phone" }]],
    ["an empty sound name", [{ type: "sound", sound: "", on: "hub" }]],
    ["an unknown type", [{ type: "fly" }]],
    ["an extra key", [{ type: "push", x: 1 }]],
  ])("rejects %s", (_label, actions) => {
    expect(validateActions(actions).length).toBeGreaterThan(0);
  });
});

const cat = {
  name: "Cat on the counter",
  modality: "visual",
  detect: "A cat standing on the kitchen counter",
  sources: "all",
  severity: "info",
  actions: [{ type: "sound", sound: "bark", on: "detecting" }],
  cooldownSec: 30,
  confirmInCloud: false,
  enabled: true,
};

describe("validateCustomRule", () => {
  it("accepts the cat rule", () => {
    expect(validateCustomRule(cat)).toEqual([]);
  });

  it("accepts an empty source list", () => {
    expect(validateCustomRule({ ...cat, sources: [] })).toEqual([]);
  });

  it.each([
    ["an empty name", { name: "" }],
    ["a 61-char name", { name: "x".repeat(61) }],
    ["a 301-char detect", { detect: "x".repeat(301) }],
    ["an unknown modality", { modality: "smell" }],
    ["an unknown severity", { severity: "high" }],
    ["a negative cooldown", { cooldownSec: -1 }],
    ["a cooldown over a day", { cooldownSec: 86401 }],
    ["a fractional cooldown", { cooldownSec: 1.5 }],
    ["sources as a bad string", { sources: "some" }],
    ["sources with a non-string", { sources: [1] }],
    ["more than 12 sources", { sources: Array.from({ length: 13 }, (_, i) => `cam${i}`) }],
    ["a 129-char source id", { sources: ["x".repeat(129)] }],
    ["confirmInCloud missing", { confirmInCloud: undefined }],
    ["bad actions", { actions: [{ type: "fly" }] }],
  ])("rejects %s", (_label, patch) => {
    expect(validateCustomRule({ ...cat, ...patch }).length).toBeGreaterThan(0);
  });

  it("rejects a non-object", () => {
    expect(validateCustomRule(null).length).toBeGreaterThan(0);
  });
});

describe("short label (P91)", () => {
  it("is optional and at most MAX_LABEL characters", () => {
    expect(MAX_LABEL).toBe(24);
    expect(validateCustomRule({ ...cat, label: "Cat on counter" })).toEqual([]);
    expect(validateCustomRule(cat)).toEqual([]);
    const long = validateCustomRule({ ...cat, label: "x".repeat(25) });
    expect(long).toHaveLength(1);
    expect(long[0].startsWith("label")).toBe(true);
    expect(validateCustomRule({ ...cat, label: "  " })[0]?.startsWith("label")).toBe(true);
  });

  it("ruleLabel prefers the label, else the name cut to 24 with an ellipsis", () => {
    expect(ruleLabel({ name: "X", label: "Cat on counter" })).toBe("Cat on counter");
    expect(ruleLabel({ name: "Baby crying" })).toBe("Baby crying");
    expect(ruleLabel({ name: "Cat on the kitchen counter" })).toBe("Cat on the kitchen coun…");
    expect(ruleLabel({ name: "Cat on the kitchen counter" })).toHaveLength(24);
    expect(ruleLabel({ name: "X", label: "  " })).toBe("X");
  });
});
