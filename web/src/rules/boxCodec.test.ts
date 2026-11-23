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

  it("drops emoji and lone surrogates from labels, so the rules' regex stays under its limit", () => {
    // Characters outside the basic plane cost the rules' regex more: 8 such labels go over
    // Firestore's 1000-expression limit (emulator probe), which would lose the verdict write.
    expect(encodeBoxes([{ label: "fire 🔥", box: [0, 0, 10, 10], kind: "rule" }])).toBe("r|fire|0,0,10,10");
    expect(encodeBoxes([{ label: "a\uD83Db", box: [0, 0, 10, 10], kind: "rule" }])).toBe("r|ab|0,0,10,10");
    expect(encodeBoxes([{ label: "🔥🔥", box: [0, 0, 10, 10], kind: "rule" }])).toBeUndefined();
    expect(encodeBoxes([{ label: "火".repeat(30), box: [0, 0, 10, 10], kind: "rule" }])).toBe(`r|${"火".repeat(24)}|0,0,10,10`);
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
  it("refuses zero-padded coordinates but reads a plain 0 (P75)", () => {
    expect(decodeBoxes("r|flame|0100,0,200,300")).toEqual([]);
    expect(decodeBoxes("r|flame|00,0,200,300")).toEqual([]);
    expect(decodeBoxes("r|flame|0,0,200,300")).toEqual([{ label: "flame", box: [0, 0, 200, 300], kind: "rule" }]);
  });

  it("reads back what encodeBoxes wrote", () => {
    expect(decodeBoxes("r|flame|100,200,300,400;p|person|0,0,1000,300")).toEqual([
      { label: "flame", box: [100, 200, 300, 400], kind: "rule" },
      { label: "person", box: [0, 0, 1000, 300], kind: "person" },
    ]);
  });

  it("reads back a 24-character non-ASCII label", () => {
    const label = `${"a".repeat(20)}火災検知`;
    expect(decodeBoxes(encodeBoxes([{ label, box: [1, 2, 3, 4], kind: "rule" }]))).toEqual([{ label, box: [1, 2, 3, 4], kind: "rule" }]);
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
