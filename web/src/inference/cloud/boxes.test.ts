import { describe, expect, it } from "vitest";
import { BOX_PROMPT, capBoxes, parseBoxes, type Box } from "./boxes";

const b = (box_2d: unknown, label: unknown = "flame") => ({ label, box_2d });

describe("parseBoxes", () => {
  it("keeps a valid box with its kind and rule", () => {
    expect(parseBoxes([b([100, 200, 300, 400])], "rule", "fire")).toEqual([
      { label: "flame", box: [100, 200, 300, 400], kind: "rule", ruleId: "fire" },
    ]);
  });

  it("omits ruleId for person boxes", () => {
    expect(parseBoxes([b([100, 200, 300, 400], "person")], "person")).toEqual([{ label: "person", box: [100, 200, 300, 400], kind: "person" }]);
  });

  it("clamps coordinates to 0..1000", () => {
    expect(parseBoxes([b([-5, 0, 1200, 500])], "rule", "fire")[0].box).toEqual([0, 0, 1000, 500]);
  });

  it("drops empty and whole-frame boxes", () => {
    expect(parseBoxes([b([300, 200, 300, 400]), b([300, 500, 400, 400]), b([0, 0, 1000, 1000]), b([10, 10, 990, 990])], "rule")).toEqual([]);
  });

  it("trims labels to 24 characters", () => {
    expect(parseBoxes([b([1, 2, 3, 4], "x".repeat(40))], "rule")[0].label).toHaveLength(24);
  });

  it("drops malformed entries", () => {
    expect(parseBoxes([1, null, "x", { label: "a" }, b([1, 2, 3]), b([1, 2, "3", 4]), b([1, 2, NaN, 4]), b([1, 2, 3, 4], 7)], "rule")).toEqual([]);
  });

  it("returns [] for non-arrays", () => {
    for (const raw of [undefined, null, "x", { box_2d: [1, 2, 3, 4] }]) expect(parseBoxes(raw, "rule")).toEqual([]);
  });

  it("caps one call at 8 boxes", () => {
    expect(parseBoxes(Array.from({ length: 10 }, () => b([1, 2, 3, 4])), "rule")).toHaveLength(8);
  });
});

describe("capBoxes", () => {
  it("keeps the first 8", () => {
    const boxes: Box[] = Array.from({ length: 10 }, (_, i) => ({ label: `b${i}`, box: [1, 2, 3, 4], kind: "rule" }));
    expect(capBoxes(boxes).map((x) => x.label)).toEqual(["b0", "b1", "b2", "b3", "b4", "b5", "b6", "b7"]);
  });
});

describe("BOX_PROMPT", () => {
  it("asks for box_2d on 0..1000 for rule things and people", () => {
    expect(BOX_PROMPT).toContain("box_2d");
    expect(BOX_PROMPT).toContain("people");
    expect(BOX_PROMPT).toContain("1000");
  });
});
