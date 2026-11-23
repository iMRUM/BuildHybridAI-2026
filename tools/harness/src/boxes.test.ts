import { describe, expect, it, vi } from "vitest";
import type { Box } from "../../../web/src/inference/cloud/boxes";
import { boxChecks, drawBoxes, safePngName } from "./boxes";

const rule: Box = { label: "flame", box: [100, 200, 300, 400], kind: "rule", ruleId: "unattended-fire" };
const person: Box = { label: "person", box: [0, 0, 500, 500], kind: "person" };

describe("boxChecks", () => {
  it("a match without a rule box fails", () => {
    expect(boxChecks(true, [])).toEqual({ ruleBoxed: false, allInFrame: true, degenerate: 0 });
    expect(boxChecks(true, [person]).ruleBoxed).toBe(false);
  });

  it("a match with a rule box passes", () => {
    expect(boxChecks(true, [rule, person])).toEqual({ ruleBoxed: true, allInFrame: true, degenerate: 0 });
  });

  it("no match needs no rule box", () => {
    expect(boxChecks(false, []).ruleBoxed).toBe(true);
  });

  it("counts boxes outside 0..1000 or empty", () => {
    const bad: Box = { ...rule, box: [300, 200, 300, 400] };
    const out: Box = { ...rule, box: [0, 0, 1001, 10] };
    expect(boxChecks(true, [rule, bad, out])).toEqual({ ruleBoxed: true, allInFrame: false, degenerate: 1 });
  });
});

describe("drawBoxes", () => {
  it("strokes one rectangle per box in canvas pixels", () => {
    const ctx = { strokeRect: vi.fn(), fillRect: vi.fn(), fillText: vi.fn(), measureText: () => ({ width: 30 }) } as unknown as CanvasRenderingContext2D;
    drawBoxes(ctx, 640, 360, [rule, person]);
    expect(ctx.strokeRect).toHaveBeenCalledTimes(2);
    expect(ctx.strokeRect).toHaveBeenNthCalledWith(1, 128, 36, 128, 72);
    expect(ctx.fillText).toHaveBeenCalledWith("flame", expect.any(Number), expect.any(Number));
  });
});

describe("safePngName", () => {
  it("allows only plain lowercase png names", () => {
    expect(safePngName("tree-fire-full.png")).toBe("tree-fire-full.png");
    expect(safePngName("../x.png")).toBeNull();
    expect(safePngName("a.json")).toBeNull();
    expect(safePngName("A b.png")).toBeNull();
  });
});
