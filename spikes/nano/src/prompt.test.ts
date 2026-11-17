import { describe, expect, it } from "vitest";
import { buildPrompt, RULES } from "./prompt";

describe("buildPrompt", () => {
  it("numbers every rule and asks for JSON", () => {
    const p = buildPrompt();
    for (const r of RULES) {
      expect(p).toContain(`${r.id}.`);
      expect(p).toContain(r.text);
    }
    expect(p).toContain("JSON");
  });
  it("has the three spike rules", () => {
    expect(RULES.map((r) => r.id)).toEqual([1, 2, 3]);
  });
});
