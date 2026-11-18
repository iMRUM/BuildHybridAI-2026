import { describe, expect, it } from "vitest";
import { PresenceTracker } from "./presence";

const W = 120;

describe("PresenceTracker.isUnattended", () => {
  it("turns unattended exactly one window after the last sighting", () => {
    const t = new PresenceTracker(0);
    t.observe("Kitchen", "camA", true, 0);
    expect(t.isUnattended("Kitchen", 119_999, W)).toBe(false);
    expect(t.isUnattended("Kitchen", 120_000, W)).toBe(true);
  });

  it("treats differently spaced or cased room labels as one room", () => {
    const t = new PresenceTracker(0);
    t.observe("Kitchen", "camA", true, 100_000);
    expect(t.isUnattended("kitchen ", 150_000, W)).toBe(false);
    expect(t.lastSeen(" KITCHEN")).toBe(100_000);
  });

  it("stays attended when one camera sees a person and another in the room does not", () => {
    const t = new PresenceTracker(0);
    t.observe("Kitchen", "camA", true, 100_000);
    t.observe("Kitchen", "camB", false, 110_000);
    expect(t.isUnattended("Kitchen", 150_000, W)).toBe(false);
  });

  it("keeps rooms separate", () => {
    const t = new PresenceTracker(0);
    t.observe("Kitchen", "camA", true, 200_000);
    expect(t.isUnattended("Hall", 200_000, W)).toBe(true);
  });

  it("waits one window after start before calling a never-seen room unattended", () => {
    const t = new PresenceTracker(0);
    expect(t.isUnattended("Kitchen", 60_000, W)).toBe(false);
    expect(t.isUnattended("Kitchen", 120_000, W)).toBe(true);
  });

  it("uses restored sightings", () => {
    const t = new PresenceTracker(100_000);
    t.restore([{ room: "Kitchen", lastPersonSeenAt: 50_000, lastSourceId: "camA" }]);
    expect(t.isUnattended("Kitchen", 169_999, W)).toBe(false);
    expect(t.isUnattended("Kitchen", 170_000, W)).toBe(true);
  });

  it("does not let an older restored sighting replace a newer live one", () => {
    const t = new PresenceTracker(0);
    t.observe("Kitchen", "camA", true, 90_000);
    t.restore([{ room: "Kitchen", lastPersonSeenAt: 50_000, lastSourceId: "camB" }]);
    expect(t.lastSeen("Kitchen")).toBe(90_000);
  });
});

describe("PresenceTracker.dirtyRooms", () => {
  it("reports a new sighting and nothing after it is saved", () => {
    const t = new PresenceTracker(0);
    t.observe("Kitchen", "camA", true, 1_000);
    expect(t.dirtyRooms(1_000)).toEqual([{ room: "Kitchen", lastPersonSeenAt: 1_000, lastSourceId: "camA" }]);
    t.markSaved(["Kitchen"], 1_000);
    expect(t.dirtyRooms(1_000)).toEqual([]);
  });

  it("throttles updates to one save per 15 s", () => {
    const t = new PresenceTracker(0);
    t.observe("Kitchen", "camA", true, 1_000);
    t.markSaved(["Kitchen"], 1_000);
    t.observe("Kitchen", "camA", true, 5_000);
    expect(t.dirtyRooms(5_000)).toEqual([]);
    expect(t.dirtyRooms(16_000)).toEqual([{ room: "Kitchen", lastPersonSeenAt: 5_000, lastSourceId: "camA" }]);
  });

  it("saves a first sighting right away even within 15 s of the last save", () => {
    const t = new PresenceTracker(0);
    t.restore([{ room: "Kitchen", lastPersonSeenAt: null, lastSourceId: null }]);
    t.markSaved(["Kitchen"], 1_000);
    t.observe("Kitchen", "camA", true, 2_000);
    expect(t.dirtyRooms(2_000)).toHaveLength(1);
  });

  it("does not write restored rooms back", () => {
    const t = new PresenceTracker(0);
    t.restore([{ room: "Kitchen", lastPersonSeenAt: 500, lastSourceId: "camA" }]);
    expect(t.dirtyRooms(1_000)).toEqual([]);
  });

  it("never reports a room just because time passed", () => {
    const t = new PresenceTracker(0);
    t.observe("Kitchen", "camA", true, 1_000);
    t.markSaved(["Kitchen"], 1_000);
    expect(t.dirtyRooms(1_000_000)).toEqual([]);
  });

  it("does not report rooms only seen empty", () => {
    const t = new PresenceTracker(0);
    t.observe("Kitchen", "camA", false, 1_000);
    expect(t.dirtyRooms(1_000)).toEqual([]);
  });
});
