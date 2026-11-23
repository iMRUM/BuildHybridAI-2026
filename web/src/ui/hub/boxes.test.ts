import { describe, expect, it } from "vitest";
import type { Box } from "../../inference/cloud/boxes";
import { coverRect, latestBoxes } from "./boxes";
import type { HubDecision } from "./routerPort";

describe("coverRect", () => {
  it("maps a full box on a same-aspect video to the whole element", () => {
    expect(coverRect([0, 0, 1000, 1000], { w: 1920, h: 1080 }, { w: 320, h: 180 })).toEqual({ x: 0, y: 0, w: 320, h: 180 });
  });

  it("maps a box on a same-aspect video proportionally", () => {
    expect(coverRect([500, 250, 1000, 750], { w: 1920, h: 1080 }, { w: 320, h: 180 })).toEqual({ x: 80, y: 90, w: 160, h: 90 });
  });

  it("follows the crop of a portrait video under object-fit: cover", () => {
    // 1080x1920 scaled to width 320 → height 568.9, centred: about 194 px cut off top and bottom.
    expect(coverRect([0, 0, 100, 1000], { w: 1080, h: 1920 }, { w: 320, h: 180 })).toBeNull();
    const band = coverRect([450, 0, 550, 1000], { w: 1080, h: 1920 }, { w: 320, h: 180 })!;
    expect(band.x).toBe(0);
    expect(band.w).toBe(320);
    expect(band.y + band.h / 2).toBeCloseTo(90, 0);
  });

  it("clips a box that is partly cropped away", () => {
    const r = coverRect([200, 0, 500, 1000], { w: 1080, h: 1920 }, { w: 320, h: 180 })!;
    expect(r.y).toBe(0);
    expect(r.h).toBeGreaterThan(0);
  });

  it("returns null before the video has a size", () => {
    expect(coverRect([0, 0, 500, 500], { w: 0, h: 0 }, { w: 320, h: 180 })).toBeNull();
  });
});

describe("latestBoxes", () => {
  const flame: Box = { label: "flame", box: [1, 2, 3, 4], kind: "rule" };
  const d = (o: Partial<HubDecision>): HubDecision => ({
    at: 1,
    where: "cloud",
    kind: "confirm",
    sourceId: "s1",
    sourceName: "Cam",
    room: "Kitchen",
    ruleIds: [],
    outcome: "confirmed",
    latencyMs: 1,
    framesSent: 1,
    ...o,
  });

  it("returns the newest decision with boxes for the source (recent is newest first)", () => {
    const recent = [d({ at: 9, kind: "frame-check", where: "device" }), d({ at: 8, sourceId: "s2", boxes: [flame], boxesAt: 8 }), d({ at: 7, boxes: [flame], boxesAt: 6 }), d({ at: 5, boxes: [], boxesAt: 5 })];
    expect(latestBoxes(recent, "s1")).toEqual({ boxes: [flame], at: 6 });
  });

  it("counts an empty box list as checked", () => {
    expect(latestBoxes([d({ boxes: [], boxesAt: 4 })], "s1")).toEqual({ boxes: [], at: 4 });
  });

  it("is null with no box decisions or no decisions", () => {
    expect(latestBoxes([d({})], "s1")).toBeNull();
    expect(latestBoxes(null, "s1")).toBeNull();
  });
});
