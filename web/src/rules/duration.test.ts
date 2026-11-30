import { describe, expect, it } from "vitest";
import { clockDuration, durationWords, splitDuration, toSeconds } from "./duration";
import { DEFAULT_COOLDOWN_SEC } from "./model";

describe("cooldown defaults", () => {
  it("each alert type has its own default", () => {
    expect(DEFAULT_COOLDOWN_SEC).toEqual({ critical: 60, warning: 300, info: 1800 });
  });
});

describe("durationWords", () => {
  it.each([
    [60, "1 minute"],
    [300, "5 minutes"],
    [1800, "30 minutes"],
    [3600, "1 hour"],
    [86400, "24 hours"],
    [90, "1 minute 30 seconds"],
    [5400, "1 hour 30 minutes"],
    [1, "1 second"],
    [0, "0 seconds"],
  ])("%i s reads %s", (sec, words) => expect(durationWords(sec)).toBe(words));
});

describe("splitDuration", () => {
  it("uses the largest unit that divides exactly", () => {
    expect(splitDuration(300)).toEqual({ amount: 5, unit: "minutes" });
    expect(splitDuration(90)).toEqual({ amount: 90, unit: "seconds" });
    expect(splitDuration(7200)).toEqual({ amount: 2, unit: "hours" });
    expect(splitDuration(0)).toEqual({ amount: 0, unit: "seconds" });
  });
});

describe("toSeconds", () => {
  it("turns an amount and a unit into whole seconds", () => {
    expect(toSeconds("10", "minutes")).toBe(600);
    expect(toSeconds("1.5", "minutes")).toBe(90);
    expect(toSeconds(" 2 ", "hours")).toBe(7200);
    expect(toSeconds("5.", "minutes")).toBe(300);
    expect(toSeconds(".5", "minutes")).toBe(30);
  });
  it("rejects blank, negative, non-numbers and fractions of a second", () => {
    expect(toSeconds("0.5", "seconds")).toBeNull();
    expect(toSeconds("", "minutes")).toBeNull();
    expect(toSeconds("-1", "seconds")).toBeNull();
    expect(toSeconds("abc", "hours")).toBeNull();
  });
  it("accepts plain decimals only (P112)", () => {
    expect(toSeconds("1e3", "seconds")).toBeNull();
    expect(toSeconds("0x10", "seconds")).toBeNull();
    expect(toSeconds("Infinity", "hours")).toBeNull();
    expect(toSeconds("+5", "minutes")).toBeNull();
  });
});

describe("clockDuration (P106)", () => {
  it.each([
    [5, "0:05"],
    [45, "0:45"],
    [100, "1:40"],
    [120, "2:00"],
    [1800, "30:00"],
    [3900, "1:05:00"],
    [0, "0:00"],
  ])("%i s reads %s", (sec, text) => {
    expect(clockDuration(sec)).toBe(text);
  });
});
