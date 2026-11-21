import { describe, expect, it } from "vitest";
import homes from "../cases/homes.json";
import rules from "../cases/rules.json";
import { validateAll, type RuleCase } from "./cases";

const R = rules as RuleCase[];

describe("committed cases", () => {
  it("are all valid", () => {
    expect(validateAll(R, [], homes)).toEqual([]);
  });

  it("rule writer: at least 40, with the hard kinds covered", () => {
    expect(R.length).toBeGreaterThanOrEqual(40);
    expect(R.filter((c) => !c.expect.ok).length).toBeGreaterThanOrEqual(8);
    expect(R.filter((c) => c.expect.modality === "audio").length).toBeGreaterThanOrEqual(8);
    expect(R.filter((c) => c.expect.actionsInclude?.some((a) => a.startsWith("sound:"))).length).toBeGreaterThanOrEqual(5);
    expect(R.filter((c) => c.expect.rooms === "all").length).toBeGreaterThanOrEqual(3);
  });
});
