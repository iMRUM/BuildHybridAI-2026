import { describe, expect, it } from "vitest";
import { DEMO_CLIPS, DEMO_SOURCES, demoClipUrl } from "./catalog";

describe("demo catalogue", () => {
  it("maps each demo source to its bundled clip URL", () => {
    expect(demoClipUrl("demo-kitchen")).toBe("/demo/fire-unattended.mp4");
    expect(demoClipUrl("demo-counter")).toBe("/demo/cat-counter.mp4");
    expect(demoClipUrl("demo-hallway")).toBe("/demo/fall-hold.mp4");
    expect(demoClipUrl("demo-nursery")).toBe("/demo/baby-crying.mp3");
  });
  it("has no clip for other sources", () => {
    expect(demoClipUrl("other")).toBeUndefined();
  });
  it("puts every camera in its own room, so presence in one clip never makes another room attended", () => {
    const rooms = DEMO_SOURCES.map((s) => s.room);
    expect(new Set(rooms).size).toBe(rooms.length);
  });
  it("lists the four clips, the mic as audio only", () => {
    expect(DEMO_CLIPS).toEqual(["fire-unattended.mp4", "cat-counter.mp4", "fall-hold.mp4", "baby-crying.mp3"]);
    expect(DEMO_SOURCES.find((s) => s.id === "demo-nursery")?.modalities).toEqual(["audio"]);
    expect(DEMO_SOURCES.every((s) => s.kind === "file")).toBe(true);
  });
});
