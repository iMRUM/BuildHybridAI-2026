import { describe, expect, it } from "vitest";
import { framePlan } from "./media";

const spec = { startSec: 1, count: 5, spacingMs: 500 };

describe("framePlan", () => {
  it("lists every frame of the spec by default", () => {
    expect(framePlan(spec)).toEqual([1, 1.5, 2, 2.5, 3]);
  });
  it("keeps the last N frames, as the router sends the most recent", () => {
    expect(framePlan(spec, 1)).toEqual([3]);
    expect(framePlan(spec, 3)).toEqual([2, 2.5, 3]);
  });
  it("clamps the count to 1..spec.count", () => {
    expect(framePlan(spec, 9)).toEqual([1, 1.5, 2, 2.5, 3]);
    expect(framePlan(spec, 0)).toEqual([3]);
  });
});
