import { describe, expect, it } from "vitest";
import { boundCloudVerdict, boundDeviceVerdict, boundText, checkinPatch } from "./eventsRepo";

describe("cloud verdict boxes (P74)", () => {
  const v = { match: true, confidence: 0.9, note: "n", latencyMs: 10 };

  it("keeps today's shape without boxes", () => {
    expect(Object.keys(boundCloudVerdict(v)!)).toEqual(["match", "confidence", "note", "latencyMs"]);
    expect(boundCloudVerdict({ ...v, boxes: "" })).toEqual(v);
    expect(boundCloudVerdict({ ...v, boxes: "nonsense" })).toEqual(v);
  });

  it("re-bounds the encoded boxes", () => {
    expect(boundCloudVerdict({ ...v, boxes: "r|flame|1,2,3,4;p|x|5,5,5,9" })!.boxes).toBe("r|flame|1,2,3,4");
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
