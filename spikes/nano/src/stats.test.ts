import { describe, expect, it } from "vitest";
import { summarize } from "./stats";

describe("summarize", () => {
  it("handles no samples", () => {
    expect(summarize([])).toEqual({ n: 0, cold: null, warmMedian: null, p95: null });
  });
  it("handles only a cold sample", () => {
    expect(summarize([900])).toEqual({ n: 1, cold: 900, warmMedian: null, p95: null });
  });
  it("separates cold from warm", () => {
    expect(summarize([900, 100, 200, 300])).toEqual({ n: 4, cold: 900, warmMedian: 200, p95: 300 });
  });
  it("uses nearest-rank p95 and even-count median", () => {
    const warm = Array.from({ length: 20 }, (_, i) => i + 1);
    expect(summarize([5000, ...warm])).toEqual({ n: 21, cold: 5000, warmMedian: 10.5, p95: 19 });
  });
});
