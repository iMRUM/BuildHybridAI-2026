import { describe, expect, it } from "vitest";
import type { Box } from "../../inference/cloud/boxes";
import { boxLabels, coverRect, latestBoxes } from "./boxes";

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

  it("reads the router's latest boxes for the source", () => {
    expect(latestBoxes({ s1: { boxes: [flame], at: 6 }, s2: { boxes: [], at: 8 } }, "s1")).toEqual({ boxes: [flame], at: 6 });
    expect(latestBoxes({ s2: { boxes: [], at: 8 } }, "s2")).toEqual({ boxes: [], at: 8 });
  });

  it("is null for a source with no boxes, or with no router", () => {
    expect(latestBoxes({}, "s1")).toBeNull();
    expect(latestBoxes(null, "s1")).toBeNull();
  });
});

describe("boxLabels (P76)", () => {
  const b = (label: string, kind: Box["kind"] = "rule"): Box => ({ label, box: [0, 0, 10, 10], kind });
  it("lists labels in box order, each once", () => {
    expect(boxLabels([b("flame"), b("person", "person"), b("person", "person")])).toBe("flame, person");
  });
  it("is empty for no boxes", () => {
    expect(boxLabels([])).toBe("");
  });
});
