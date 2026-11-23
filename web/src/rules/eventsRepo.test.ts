import { describe, expect, it } from "vitest";
import { boundBoxes, boundCloudVerdict, boundDeviceVerdict, boundText, checkinPatch } from "./eventsRepo";

describe("boundBoxes (P74)", () => {
  it("drops ruleId, clamps, trims and caps", () => {
    const many = Array.from({ length: 10 }, (_, i) => ({ label: `x${i}`, box: [0, 0, 10, 10], kind: "rule", ruleId: "fire" }));
    const out = boundBoxes(many)!;
    expect(out).toHaveLength(8);
    expect(out[0]).toEqual({ label: "x0", box: [0, 0, 10, 10], kind: "rule" });
    expect(boundBoxes([{ label: "a".repeat(30), box: [-5, 2.4, 1200, 900], kind: "person" }])).toEqual([
      { label: "a".repeat(24), box: [0, 2, 1000, 900], kind: "person" },
    ]);
  });

  it("drops malformed boxes and returns undefined when none are left", () => {
    expect(
      boundBoxes([
        { label: " ", box: [0, 0, 10, 10], kind: "rule" },
        { label: "a", box: [0, 0, 10], kind: "rule" },
        { label: "a", box: [0, 0, 10, 10], kind: "cat" },
        { label: "a", box: [10, 0, 10, 10], kind: "rule" },
        { label: "a", box: [0, NaN, 10, 10], kind: "rule" },
      ]),
    ).toBeUndefined();
    expect(boundBoxes([])).toBeUndefined();
    expect(boundBoxes(undefined)).toBeUndefined();
  });

  it("boundCloudVerdict keeps today's shape without boxes", () => {
    const v = { match: true, confidence: 0.9, note: "n", latencyMs: 10 };
    expect(boundCloudVerdict({ ...v, boxes: [] })).toEqual(v);
    expect(Object.keys(boundCloudVerdict(v)!)).toEqual(["match", "confidence", "note", "latencyMs"]);
    expect(boundCloudVerdict({ ...v, boxes: [{ label: "flame", box: [1, 2, 3, 4], kind: "rule" }] })!.boxes).toEqual([
      { label: "flame", box: [1, 2, 3, 4], kind: "rule" },
    ]);
  });

  it("a device verdict never gains boxes", () => {
    expect(boundDeviceVerdict({ match: true, confidence: 0.5, personPresent: false, note: "", latencyMs: 1 })).not.toHaveProperty("boxes");
  });
});

describe("bounding model output before it is written", () => {
  it("truncates long text to the rules' limit", () => {
    expect(boundText("x".repeat(600), 500)).toHaveLength(500);
    expect(boundText("short", 500)).toBe("short");
  });

  it("clamps a device verdict's confidence, latency and note", () => {
    expect(
      boundDeviceVerdict({ match: true, confidence: 90, personPresent: false, note: "n".repeat(501), latencyMs: -3 }),
    ).toEqual({ match: true, confidence: 1, personPresent: false, note: "n".repeat(500), latencyMs: 0 });
    expect(boundDeviceVerdict({ match: false, confidence: NaN, personPresent: true, note: "", latencyMs: 9e9 })).toEqual({
      match: false,
      confidence: 0,
      personPresent: true,
      note: "",
      latencyMs: 600_000,
    });
  });

  it("clamps a cloud verdict the same way", () => {
    expect(boundCloudVerdict({ match: true, confidence: -1, note: "ok", latencyMs: 1500 })).toEqual({
      match: true,
      confidence: 0,
      note: "ok",
      latencyMs: 1500,
    });
  });

  it("leaves a null verdict alone", () => {
    expect(boundDeviceVerdict(null)).toBeNull();
    expect(boundCloudVerdict(null)).toBeNull();
  });
});

describe("checkinPatch (P34)", () => {
  it("writes only the check-in, with a one-line transcript of at most 200 chars and no reason", () => {
    const p = checkinPatch({ outcome: "needs-help", transcript: "help\n  me " + "x".repeat(300), reason: "r" });
    expect(Object.keys(p)).toEqual(["checkin"]);
    expect(p.checkin.outcome).toBe("needs-help");
    expect(p.checkin.transcript).toHaveLength(200);
    expect(p.checkin.transcript.startsWith("help me x")).toBe(true);
    expect(p.checkin).not.toHaveProperty("reason");
    expect(p.checkin).toHaveProperty("at");
  });
});
