import { describe, expect, it } from "vitest";
import { mkCase } from "./fixtures";
import { toMarkdown } from "./report";
import type { Run } from "./score";

const run = (caseId: string, model: string, outcome: Run["outcome"], heard = ""): Run => ({
  caseId, model, outcome, heard, latencyMs: 900, costUsd: 0.0004,
});

describe("toMarkdown", () => {
  const md = toMarkdown({
    date: "2026-11-22",
    pricesChecked: "2026-11-21",
    models: ["gemini-3.5-flash-lite"],
    cases: [mkCase("c01", "needs-help", "tune", { tag: "help" }), mkCase("c02", "ok"), mkCase("c03", "ok")],
    runs: [run("c01", "gemini-3.5-flash-lite", "ok", "I'm fine"), run("c02", "gemini-3.5-flash-lite", "ok", "fine")],
    split: "tune",
    note: "baseline",
  });

  it("says the set is synthetic and names the split and note", () => {
    expect(md).toContain("Synthetic set (Gemini TTS + Web Audio mixing)");
    expect(md).toContain("tune");
    expect(md).toContain("baseline");
  });

  it("has a summary row per model with the ship bar", () => {
    expect(md).toMatch(/\| model \| n \| outcome acc \| action acc \| ok kept \| unsafe \|.*\$\/check-in/);
    expect(md).toMatch(/\| gemini-3\.5-flash-lite \| 2 \|/);
    expect(md).toMatch(/ships: no/);
  });

  it("lists unsafe cases with what was heard, and missing ids", () => {
    expect(md).toMatch(/## Unsafe[\s\S]*c01[\s\S]*I'm fine/);
    expect(md).toMatch(/missing: c03/);
  });
});
