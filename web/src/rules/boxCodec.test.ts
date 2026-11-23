import { describe, expect, it } from "vitest";
import { decodeBoxes, encodeBoxes } from "./boxCodec";

describe("encodeBoxes (P74)", () => {
  it("writes the rules' string form and drops ruleId", () => {
    expect(
      encodeBoxes([
        { label: "flame", box: [100, 200, 300, 400], kind: "rule", ruleId: "unattended-fire" },
        { label: "person", box: [0, 0, 1000, 300], kind: "person" },
      ]),
    ).toBe("r|flame|100,200,300,400;p|person|0,0,1000,300");
  });

  it("clamps, rounds, trims labels and strips the separators", () => {
    expect(encodeBoxes([{ label: ` ${"a".repeat(30)}`, box: [-5, 2.4, 1200, 900], kind: "person" }])).toBe(`p|${"a".repeat(24)}|0,2,1000,900`);
    expect(encodeBoxes([{ label: "a|b;c", box: [0, 0, 10, 10], kind: "rule" }])).toBe("r|a b c|0,0,10,10");
  });

  it("caps at 8 boxes", () => {
    const many = Array.from({ length: 10 }, (_, i) => ({ label: `x${i}`, box: [0, 0, 10, 10], kind: "rule" }));
    expect(encodeBoxes(many)!.split(";")).toHaveLength(8);
  });

  it("drops malformed boxes and returns undefined when none are left", () => {
    expect(
      encodeBoxes([
        { label: " ", box: [0, 0, 10, 10], kind: "rule" },
        { label: "|", box: [0, 0, 10, 10], kind: "rule" },
        { label: "a", box: [0, 0, 10], kind: "rule" },
        { label: "a", box: [0, 0, 10, 10], kind: "cat" },
        { label: "a", box: [10, 0, 10, 10], kind: "rule" },
        { label: "a", box: [0, NaN, 10, 10], kind: "rule" },
      ]),
    ).toBeUndefined();
    expect(encodeBoxes([])).toBeUndefined();
    expect(encodeBoxes(undefined)).toBeUndefined();
  });
});

describe("decodeBoxes (P74)", () => {
  it("reads back what encodeBoxes wrote", () => {
    expect(decodeBoxes("r|flame|100,200,300,400;p|person|0,0,1000,300")).toEqual([
      { label: "flame", box: [100, 200, 300, 400], kind: "rule" },
      { label: "person", box: [0, 0, 1000, 300], kind: "person" },
    ]);
  });

  it("skips bad parts and reads nothing from a non-string", () => {
    expect(decodeBoxes("r|flame|100,200,300,400;x|bad|0,0,1,1;p|p|5,5,5,9;r|ok|0,0,2000,1")).toEqual([
      { label: "flame", box: [100, 200, 300, 400], kind: "rule" },
    ]);
    expect(decodeBoxes(undefined)).toEqual([]);
    expect(decodeBoxes(["r|flame|1,2,3,4"])).toEqual([]);
    expect(decodeBoxes("")).toEqual([]);
  });
});
