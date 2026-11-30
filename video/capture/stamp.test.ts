import { describe, expect, it } from "vitest";
import { BITS, CELL, decodeRow, timeMap } from "./stamp";

const row = (v: number) => {
  const out: number[] = [];
  for (let i = 0; i < BITS; i++) for (let c = 0; c < CELL; c++) out.push((v >> (BITS - 1 - i)) & 1 ? 250 : 5);
  return out;
};

describe("decodeRow", () => {
  it("reads back centiseconds as ms", () => {
    expect(decodeRow(row(12345))).toBe(123450);
  });
  it("rejects an all-white or all-black row (a blank page before the stamp draws)", () => {
    expect(decodeRow(new Array(BITS * CELL).fill(250))).toBeNull();
    expect(decodeRow(new Array(BITS * CELL).fill(5))).toBeNull();
  });
  it("rejects a row that is not a stamp (mid-gray)", () => {
    expect(decodeRow(new Array(BITS * CELL).fill(128))).toBeNull();
  });
});

describe("timeMap", () => {
  // Video runs 10% slow: 1.1 video seconds per take second; t0 is 2000 ms after base.
  const samples: [number, number | null][] = [0, 1, 2, 3, 4, 5].map((k) => [k * 1.1, 2000 + k * 1000]);
  samples.splice(3, 0, [3.0, 999999], [3.1, null]); // a bad decode and a miss
  const map = timeMap(samples, 2000);

  it("maps take time to video time through the drift", () => {
    expect(map(2)).toBeCloseTo(2.2, 5);
    expect(map(4.5)).toBeCloseTo(4.95, 5);
  });

  it("extrapolates past the last sample", () => {
    expect(map(6)).toBeCloseTo(6.6, 5);
  });

  it("throws with no usable samples", () => {
    expect(() => timeMap([[0, null]], 0)).toThrow(/no time stamps/);
  });
});
