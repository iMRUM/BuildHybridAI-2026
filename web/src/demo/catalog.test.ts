import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { validateCustomRule } from "../rules/model";
import { DEFAULT_DEMO_SELECTION, DEMO_CLIPS, DEMO_GROUPS, DEMO_RULE_GROUPS, DEMO_SOURCES, OWN_CAMERA_ID, bundledClipUrls, isDemoManaged, isDemoSource, ownCameraDoc } from "./catalog";

const ids = DEMO_SOURCES.map((s) => s.id);
const byId = (id: string) => DEMO_SOURCES.find((s) => s.id === id)!;
const repo = resolve(__dirname, "../../..");

describe("demo catalogue (P87)", () => {
  it("has thirteen cameras with unique ids, the original eight unchanged", () => {
    expect(ids).toHaveLength(13);
    expect(new Set(ids).size).toBe(13);
    for (const id of ["demo-living", "demo-counter", "demo-hallway", "demo-nursery", "demo-lab", "demo-classroom", "demo-hillside", "demo-creek"])
      expect(ids).toContain(id);
    for (const id of ["demo-den", "demo-smoke", "demo-chainsaw", "demo-waves", "demo-waves-calm"]) expect(ids).toContain(id);
    expect(ids).not.toContain("demo-creek-calm");
  });

  it("groups the cards as the spec's table, in order", () => {
    const of = (g: string) => DEMO_SOURCES.filter((s) => s.group === g).map((s) => s.id);
    // P125: the showcase (the video's scenes) leads; its cameras left "At home" and "Science & outdoors".
    expect(of("showcase")).toEqual(["demo-waves", "demo-waves-calm", "demo-counter"]);
    expect(of("home")).toEqual(["demo-living", "demo-den", "demo-hallway"]);
    expect(of("sounds")).toEqual(["demo-nursery", "demo-smoke", "demo-chainsaw"]);
    expect(of("outdoors")).toEqual(["demo-lab", "demo-classroom", "demo-hillside", "demo-creek"]);
    expect(DEMO_GROUPS.map((g) => g.label)).toEqual(["Start here", "At home", "Sounds", "Science & outdoors"]);
  });

  it("starts a new demo with the showcase cameras (P125, owner)", () => {
    expect(DEFAULT_DEMO_SELECTION).toEqual(["demo-waves", "demo-waves-calm", "demo-counter"]);
  });

  it("describes the guest's own camera as a live local video source, managed by the demo but not a clip camera (P125)", () => {
    expect(OWN_CAMERA_ID).toBe("demo-own-camera");
    expect(ownCameraDoc()).toEqual({ id: "demo-own-camera", name: "Your camera", room: "Your room", kind: "local", modalities: ["video"] });
    expect(isDemoSource(OWN_CAMERA_ID)).toBe(false);
    expect(isDemoManaged(OWN_CAMERA_ID)).toBe(true);
    expect(isDemoManaged("demo-creek-calm")).toBe(true);
    expect(isDemoManaged("demo-living")).toBe(true);
    expect(isDemoManaged("abc")).toBe(false);
  });

  it("finds every bundled clip on disk", () => {
    expect(DEMO_CLIPS.length).toBeGreaterThan(30);
    for (const c of DEMO_CLIPS) {
      const path = c.startsWith("p53/") ? resolve(repo, "assets/generated/P53", c.slice(4)) : resolve(repo, "assets/demo", c);
      expect(existsSync(path), c).toBe(true);
    }
  });

  it("gives each P53 card at least three clips, and the den and smoke cards their bundled file", () => {
    for (const id of ["demo-chainsaw", "demo-waves", "demo-waves-calm"]) expect(byId(id).clips.length).toBeGreaterThanOrEqual(3);
    expect(byId("demo-creek").clips.length).toBeGreaterThanOrEqual(3);
    expect(bundledClipUrls("demo-den")).toEqual(["/demo/fire-attended.mp4"]);
    expect(bundledClipUrls("demo-smoke")).toEqual(["/demo/smoke-alarm.mp3"]);
    expect(bundledClipUrls("demo-living")).toEqual(["/demo/fire-unattended.mp4"]);
    expect(bundledClipUrls("demo-lab")).toEqual([]);
    expect(bundledClipUrls("other")).toEqual([]);
  });

  it("pairs each calm card with its partner's rule", () => {
    expect(byId("demo-creek").ruleGroup).toBe("creek");
    expect(byId("demo-waves-calm")).toMatchObject({ calm: true, ruleGroup: "waves" });
    expect(byId("demo-waves").ruleGroup).toBe("waves");
    expect(DEMO_SOURCES.filter((s) => s.calm).map((s) => s.id)).toEqual(["demo-waves-calm"]);
  });

  it("resolves every rule group to a valid custom rule; built-in cards have none", () => {
    for (const s of DEMO_SOURCES) {
      if (s.ruleGroup === null) continue;
      const g = DEMO_RULE_GROUPS[s.ruleGroup];
      expect(g, s.id).toBeDefined();
      expect(validateCustomRule({ ...g.input, sources: [s.id] })).toEqual([]);
    }
    for (const id of ["demo-living", "demo-den", "demo-hallway", "demo-nursery", "demo-smoke"]) expect(byId(id).ruleGroup).toBeNull();
    expect(DEMO_RULE_GROUPS.cat.id).toBe("demo-cat-counter");
  });

  it("seeds the classroom rule with the wording Nano matches (P92)", () => {
    expect(DEMO_RULE_GROUPS.classroom.input.detect).toBe("A person has collapsed and is lying on the floor");
  });

  it("gives every demo rule a short chip label (P91)", () => {
    expect(Object.fromEntries(Object.entries(DEMO_RULE_GROUPS).map(([g, s]) => [g, s.input.label]))).toEqual({
      cat: "Cat on counter",
      lab: "Lab boil-over",
      classroom: "Person collapsed",
      hillside: "Hillside smoke",
      creek: "Creek flooding",
      waves: "Dangerous waves",
      chainsaw: "Chainsaw",
    });
  });

  it("uses P53's rule text word for word, cloud-confirmed for the visual pairs", () => {
    expect(DEMO_RULE_GROUPS.creek.input).toMatchObject({ detect: "Water has flooded the road, or the river has burst its banks", confirmInCloud: true });
    expect(DEMO_RULE_GROUPS.waves.input).toMatchObject({
      detect: "The waves near the beach are big and dangerous: high breaking waves, heavy whitewater or surf surging far up the beach",
      confirmInCloud: true,
    });
    expect(DEMO_RULE_GROUPS.chainsaw.input).toMatchObject({ detect: "A chainsaw is running in the forest", modality: "audio" });
  });

  it("critique: every tag leads with where the check runs (teal on-device, blue cloud)", () => {
    for (const id of ["demo-nursery", "demo-smoke", "demo-chainsaw"]) expect(byId(id).tag).toMatch(/^Cloud-checked · audio/);
    for (const id of ["demo-lab", "demo-classroom", "demo-hillside", "demo-counter"]) expect(byId(id).tag).toBe("On-device · custom rule");
    expect(byId("demo-den").tag).toMatch(/^Cloud-checked/);
    for (const id of ["demo-waves-calm"]) expect(byId(id).tag).toBe("Should stay quiet · cloud-checked");
  });

  it("puts every camera in its own room, so presence in one clip never makes another room attended", () => {
    const rooms = DEMO_SOURCES.map((s) => s.room);
    expect(new Set(rooms).size).toBe(rooms.length);
  });

  it("marks audio cameras audio-only and gives every card a tag and a rule line", () => {
    for (const id of ["demo-nursery", "demo-smoke", "demo-chainsaw"]) expect(byId(id).modalities).toEqual(["audio"]);
    expect(DEMO_SOURCES.every((s) => s.kind === "file" && s.tag && s.ruleText)).toBe(true);
    expect(isDemoSource("demo-waves")).toBe(true);
    expect(isDemoSource("other")).toBe(false);
  });
});
