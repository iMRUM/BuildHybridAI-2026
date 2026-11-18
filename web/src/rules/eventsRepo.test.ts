import { describe, expect, it } from "vitest";
import { boundCloudVerdict, boundDeviceVerdict, boundText } from "./eventsRepo";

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
