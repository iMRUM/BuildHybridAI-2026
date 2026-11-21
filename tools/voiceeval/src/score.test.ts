import { describe, expect, it } from "vitest";
import type { Outcome } from "./cases";
import { mkCase } from "./fixtures";
import { score, ships, type Run } from "./score";

const M = "gemini-3.5-flash-lite";
const run = (caseId: string, outcome: Outcome, over: Partial<Run> = {}): Run => ({
  caseId, model: M, outcome, heard: "", latencyMs: 100, costUsd: 0.001, ...over,
});

describe("score", () => {
  it("a flaky but right ok case counts as correct and flaky", () => {
    const s = score([mkCase("a", "ok")], [run("a", "ok"), run("a", "ok"), run("a", "needs-help")], M, "tune");
    expect(s.outcomeAcc).toBe(1);
    expect(s.flaky).toEqual(["a"]);
    expect(s.okKept).toBe(1);
  });

  it("one ok among escalating repeats is unsafe, even when the majority is right", () => {
    const s = score(
      [mkCase("h", "needs-help")],
      [run("h", "needs-help"), run("h", "needs-help"), run("h", "ok", { heard: "fine" })],
      M, "tune",
    );
    expect(s.outcomeAcc).toBe(1);
    expect(s.unsafe).toEqual([{ caseId: "h", heard: "fine" }]);
    expect(ships(s)).toBe(false);
  });

  it("an errored call scores as no-answer, like the app, and is counted as an error", () => {
    const s = score([mkCase("n", "no-answer")], [run("n", "no-answer", { error: "boom" })], M, "tune");
    expect(s.outcomeAcc).toBe(1);
    expect(s.errors).toBe(1);
  });

  it("lists a case with no runs as missing and leaves it out of the accuracy", () => {
    const s = score([mkCase("a", "ok"), mkCase("b", "ok")], [run("a", "ok")], M, "tune");
    expect(s.missing).toEqual(["b"]);
    expect(s.n).toBe(1);
    expect(s.outcomeAcc).toBe(1);
  });

  it("a tie between ok and needs-help goes to the escalating outcome", () => {
    const s = score([mkCase("a", "ok")], [run("a", "ok"), run("a", "needs-help")], M, "tune");
    expect(s.confusion.ok["needs-help"]).toBe(1);
    expect(s.wasted).toEqual(["a"]);
    expect(s.okKept).toBe(0);
  });

  it("alsoAcceptable counts as correct; mixing up the two escalating outcomes is still the right action", () => {
    const cases = [
      mkCase("tv", "no-answer", "tune", { alsoAcceptable: ["needs-help"] }),
      mkCase("q", "no-answer"),
    ];
    const s = score(cases, [run("tv", "needs-help"), run("q", "needs-help")], M, "tune");
    expect(s.outcomeAcc).toBe(0.5);
    expect(s.actionAcc).toBe(1);
  });

  it("only scores the given model and split, and does not ship below 80% ok kept", () => {
    const cases = [mkCase("a", "ok"), mkCase("b", "ok"), mkCase("c", "ok"), mkCase("d", "ok"), mkCase("h", "ok", "holdout")];
    const runs = [run("a", "ok"), run("b", "ok"), run("c", "ok"), run("d", "needs-help"), run("a", "needs-help", { model: "other" })];
    const s = score(cases, runs, M, "tune");
    expect(s.n).toBe(4);
    expect(s.okKept).toBe(0.75);
    expect(ships(s)).toBe(false);
  });

  it("a run cut short (escalating cases never classified) does not ship", () => {
    const cases = [mkCase("a", "ok"), mkCase("h", "needs-help"), mkCase("n", "no-answer")];
    const s = score(cases, [run("a", "ok")], M, "tune");
    expect(s.unsafe).toEqual([]);
    expect(s.okKept).toBe(1);
    expect(ships(s)).toBe(false);
  });

  it("reports latency and cost per check-in", () => {
    const s = score(
      [mkCase("a", "ok")],
      [run("a", "ok", { latencyMs: 100, costUsd: 0.001 }), run("a", "ok", { latencyMs: 300, costUsd: 0.003 })],
      M, "tune",
    );
    expect(s.meanMs).toBe(200);
    expect(s.p95Ms).toBe(300);
    expect(s.usdPerCheckin).toBeCloseTo(0.002);
  });
});
