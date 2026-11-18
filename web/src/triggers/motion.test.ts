import { describe, expect, it } from "vitest";
import { changedFraction, MotionDetector, toLuma } from "./motion";

const W = 160;
const H = 90;

function frame(fill = 100): Uint8Array {
  return new Uint8Array(W * H).fill(fill);
}

/** A copy of `base` with a 40×30 block at (x, y) set to base+100. */
function withBlock(base: Uint8Array, x: number, y: number): Uint8Array {
  const f = base.slice();
  for (let r = y; r < y + 30; r++) for (let c = x; c < x + 40; c++) f[r * W + c] = base[r * W + c] + 100;
  return f;
}

describe("toLuma", () => {
  it("weights RGB by Rec. 601", () => {
    expect(Array.from(toLuma(new Uint8ClampedArray([255, 0, 0, 255])))).toEqual([76]);
  });
});

describe("changedFraction", () => {
  it("is 0 for identical frames", () => {
    expect(changedFraction(frame(), frame(), 25)).toBe(0);
  });

  it("ignores noise below the pixel delta", () => {
    const a = frame();
    const b = a.map((v, i) => v + (i % 2 ? 10 : -10));
    expect(changedFraction(a, b, 25)).toBe(0);
  });

  it("counts the changed share of pixels", () => {
    const a = frame();
    expect(changedFraction(a, withBlock(a, 10, 10), 25)).toBeCloseTo(1200 / 14400, 6);
  });

  it("throws on a length mismatch", () => {
    expect(() => changedFraction(frame(), new Uint8Array(4), 25)).toThrow(RangeError);
  });
});

describe("MotionDetector", () => {
  it("fires on change, then waits out the gap", () => {
    const d = new MotionDetector();
    const base = frame();
    expect(d.push(base, 0)).toEqual({ fraction: 0, fired: false });
    expect(d.push(withBlock(base, 10, 10), 1000).fired).toBe(true);
    expect(d.push(withBlock(base, 80, 40), 2000).fired).toBe(false);
    expect(d.push(withBlock(base, 10, 50), 4001).fired).toBe(true);
  });

  it("reports 0 for a frozen picture", () => {
    const d = new MotionDetector();
    d.push(frame(), 0);
    expect(d.push(frame(), 333)).toEqual({ fraction: 0, fired: false });
  });

  it("resets instead of throwing when the frame size changes", () => {
    const d = new MotionDetector();
    d.push(frame(), 0);
    expect(d.push(new Uint8Array(10), 333)).toEqual({ fraction: 0, fired: false });
  });
});
