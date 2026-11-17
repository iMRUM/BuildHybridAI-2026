import { describe, expect, it } from "vitest";
import { validateResponse } from "./validate";

const item = (ruleId: number, over: Record<string, unknown> = {}) => ({
  ruleId, match: false, confidence: 0.2, personPresent: true, note: "n", ...over,
});
const ids = [1, 2, 3];

describe("validateResponse", () => {
  it("accepts a valid 3-item array", () => {
    const r = validateResponse(JSON.stringify([item(1), item(2), item(3)]), ids);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.results).toHaveLength(3);
  });
  it("accepts a ```json fenced array", () => {
    const text = "```json\n" + JSON.stringify([item(1), item(2), item(3)]) + "\n```";
    expect(validateResponse(text, ids).ok).toBe(true);
  });
  it("rejects a missing rule", () => {
    const r = validateResponse(JSON.stringify([item(1), item(2)]), ids);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/missing.*3/);
  });
  it("rejects an extra rule id", () => {
    const r = validateResponse(JSON.stringify([item(1), item(2), item(3), item(4)]), ids);
    expect(r.ok).toBe(false);
  });
  it("rejects a duplicate rule id", () => {
    const r = validateResponse(JSON.stringify([item(1), item(1), item(2), item(3)]), ids);
    expect(r.ok).toBe(false);
  });
  it("rejects confidence outside 0..1", () => {
    const r = validateResponse(JSON.stringify([item(1, { confidence: 1.5 }), item(2), item(3)]), ids);
    expect(r.ok).toBe(false);
  });
  it("rejects a wrongly typed field", () => {
    const r = validateResponse(JSON.stringify([item(1, { match: "yes" }), item(2), item(3)]), ids);
    expect(r.ok).toBe(false);
  });
  it("rejects non-JSON text", () => {
    const r = validateResponse("not json", ids);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/json/i);
  });
  it("rejects an object instead of an array", () => {
    expect(validateResponse(JSON.stringify(item(1)), ids).ok).toBe(false);
  });
});
