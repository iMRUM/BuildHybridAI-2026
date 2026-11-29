import { describe, expect, it } from "vitest";
import { DEMO_CLIPS, DEMO_SOURCES, bundledClipUrl, isDemoSource } from "./catalog";

describe("demo catalogue", () => {
  it("maps each original demo source to its bundled clip URL", () => {
    expect(bundledClipUrl("demo-living")).toBe("/demo/fire-unattended.mp4");
    expect(bundledClipUrl("demo-counter")).toBe("/demo/cat-counter-hold.mp4");
    expect(bundledClipUrl("demo-hallway")).toBe("/demo/fall-hold.mp4");
    expect(bundledClipUrl("demo-nursery")).toBe("/demo/baby-crying.mp3");
  });
  it("names each camera's room after what its clip shows", () => {
    const room = (id: string) => DEMO_SOURCES.find((s) => s.id === id)?.room;
    expect(room("demo-living")).toBe("Living room"); // NIST tree fire in a living room
    expect(room("demo-counter")).toBe("Kitchen"); // cat on a kitchen counter
    expect(room("demo-hallway")).toBe("Hallway");
    expect(room("demo-nursery")).toBe("Nursery");
    expect(room("demo-lab")).toBe("Science lab");
    expect(room("demo-classroom")).toBe("Classroom");
    expect(room("demo-hillside")).toBe("Hillside");
    expect(room("demo-creek")).toBe("Creek");
  });
  it("has no bundled clip for other sources or the generated-only cameras", () => {
    expect(bundledClipUrl("other")).toBeUndefined();
    expect(bundledClipUrl("demo-creek")).toBeUndefined();
    expect(isDemoSource("demo-creek")).toBe(true);
    expect(isDemoSource("other")).toBe(false);
  });
  it("puts every camera in its own room, so presence in one clip never makes another room attended", () => {
    const rooms = DEMO_SOURCES.map((s) => s.room);
    expect(rooms).toHaveLength(8);
    expect(new Set(rooms).size).toBe(rooms.length);
  });
  it("lists the four bundled clips, the mic as audio only, one scenario per camera", () => {
    expect(DEMO_CLIPS).toEqual(["fire-unattended.mp4", "cat-counter-hold.mp4", "fall-hold.mp4", "baby-crying.mp3"]);
    expect(DEMO_SOURCES.find((s) => s.id === "demo-nursery")?.modalities).toEqual(["audio"]);
    expect(DEMO_SOURCES.every((s) => s.kind === "file")).toBe(true);
    expect(new Set(DEMO_SOURCES.map((s) => s.scenario)).size).toBe(8);
  });
});
