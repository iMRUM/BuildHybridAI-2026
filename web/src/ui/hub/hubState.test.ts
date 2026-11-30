import { describe, expect, it } from "vitest";
import { Timestamp } from "firebase/firestore";
import { emptySnapshot } from "./routerPort";
import { ALERT_WINDOW_MS, CHECK_STALE_MS, alarmFor, hubStatus, roomList, supersededFires, tileAlert, watchingLine } from "./hubState";
import { event } from "./fixtures.test-util";

const NOW = 10_000_000;
const at = (ms: number) => Timestamp.fromMillis(ms);
const attended = (p = {}) =>
  event({ id: "a", ruleId: "fire-attended", ruleName: "Fire or smoke (people present)", severity: "warning", createdAt: at(NOW - 180_000), ...p });
const unattended = (p = {}) => event({ id: "u", ruleId: "unattended-fire", ruleName: "Unattended fire", createdAt: at(NOW - 10_000), ...p });
const src = (id: string, room: string, video = true, status = "live") => ({ source: { id, room, modalities: video ? ["video"] : ["audio"] }, status });
const running = { ...emptySnapshot({ state: "available" }), connected: true, state: "running" as const };

describe("supersededFires", () => {
  it("a later unattended fire in the same room takes over the people-present one", () => {
    const m = supersededFires([unattended(), attended()]);
    expect([...m.keys()]).toEqual(["a"]);
    expect(m.get("a")?.id).toBe("u");
  });
  it("matches the room, not the camera, and ignores case", () => {
    expect(supersededFires([unattended({ sourceId: "s2", room: "kitchen" }), attended()]).has("a")).toBe(true);
    expect(supersededFires([unattended({ room: "Hall" }), attended()]).size).toBe(0);
  });
  it("stays folded once answered, and leaves a dismissed or later people-present fire alone", () => {
    expect(supersededFires([unattended(), attended({ ack: { by: "u", at: at(NOW), kind: "seen" } })]).size).toBe(1);
    expect(supersededFires([unattended({ status: "dismissed" }), attended()]).size).toBe(0);
    expect(supersededFires([attended({ createdAt: at(NOW) }), unattended()]).size).toBe(0);
  });
});

describe("tileAlert", () => {
  it("a critical alarm stays until answered, however old", () => {
    const old = event({ createdAt: at(NOW - ALERT_WINDOW_MS * 6) });
    expect(tileAlert("s1", [old], NOW)).toBe("critical");
    expect(tileAlert("s1", [{ ...old, ack: { by: "u", at: at(NOW), kind: "seen" } }], NOW)).toBeNull();
  });
  it("an older open alarm still wins over a newer warning on the same camera", () => {
    const warn = event({ id: "w", severity: "warning", ruleName: "Cat on the counter", createdAt: at(NOW - 1000) });
    expect(tileAlert("s1", [warn, event({ createdAt: at(NOW - 60_000) })], NOW)).toBe("critical");
  });
  it("a warning fades after the window", () => {
    const warn = event({ severity: "warning", createdAt: at(NOW - 1000) });
    expect(tileAlert("s1", [warn], NOW)).toBe("warning");
    expect(tileAlert("s1", [{ ...warn, createdAt: at(NOW - ALERT_WINDOW_MS - 1) }], NOW)).toBeNull();
  });
});

describe("roomList / watchingLine", () => {
  it("names rooms once, in plain words", () => {
    expect(roomList(["Kitchen"])).toBe("Kitchen");
    expect(roomList(["Kitchen", "kitchen", "Hall"])).toBe("Kitchen and Hall");
    expect(roomList(["A", "B", "C"])).toBe("A, B and C");
    expect(roomList(["A", "B", "C", "D"])).toBe("A, B and 2 more rooms");
  });
  it("says where cameras and mics are checked", () => {
    expect(watchingLine([src("1", "Kitchen"), src("2", "Nursery", false)], "laptop")).toBe(
      "Watching Kitchen, checked on this laptop. Listening in Nursery, checked in the cloud.",
    );
    expect(watchingLine([src("1", "Kitchen")], "cloud")).toBe("Watching Kitchen, checked in the cloud.");
    expect(watchingLine([src("1", "Kitchen", true, "starting")], "laptop")).toBe("Waiting for the cameras to connect.");
  });
});

describe("hubStatus", () => {
  it("an unanswered alarm comes first, with where to answer it", () => {
    const s = hubStatus({ snap: running, sources: [src("s1", "Kitchen")], events: [unattended()], now: NOW });
    expect(s).toEqual({ tone: "alarm", headline: "Unattended fire in the Kitchen.", detail: "Started just now. Answer it on the Kitchen tile, or on a phone." });
  });
  it("all quiet says what is watching", () => {
    const s = hubStatus({ snap: running, sources: [src("s1", "Kitchen")], events: [], now: NOW });
    expect(s).toEqual({ tone: "quiet", headline: "All quiet at home.", detail: "Watching Kitchen, checked on this laptop." });
  });
  it("without Gemini Nano, says plainly that cameras are paused", () => {
    const snap = { ...running, model: { state: "unavailable" as const }, state: "paused" as const };
    const s = hubStatus({ snap, sources: [src("s1", "Kitchen"), src("s2", "Nursery", false)], events: [], now: NOW });
    expect(s.tone).toBe("warn");
    expect(s.headline).toBe("Cameras are paused.");
    expect(s.detail).toMatch(/^This Chrome can't run Gemini Nano.*nothing is looking at them\. Listening in Nursery, checked in the cloud\.$/);
  });
  it("cloud vision says the cameras are checked in the cloud", () => {
    const snap = { ...running, model: { state: "unavailable" as const }, state: "cloud-vision" as const };
    expect(hubStatus({ snap, sources: [src("s1", "Kitchen")], events: [], now: NOW }).detail).toBe("Watching Kitchen, checked in the cloud.");
  });
  it("an empty hub says what will happen", () => {
    const s = hubStatus({ snap: running, sources: [], events: [], now: NOW });
    expect(s.headline).toBe("Nothing is being watched yet.");
  });
  it("starting, locked and failed hubs say so", () => {
    expect(hubStatus({ snap: { ...running, state: "starting" }, sources: [], events: [], now: NOW }).headline).toBe("Starting the hub…");
    expect(hubStatus({ snap: { ...running, state: "locked" }, sources: [], events: [], now: NOW }).headline).toBe("This hub is already running in another tab.");
    expect(hubStatus({ snap: { ...running, state: "off", error: "x" }, sources: [], events: [], now: NOW }).headline).toBe("The hub didn't start.");
  });
  it("a recent warning is named, an old one is not", () => {
    const w = event({ severity: "warning", ruleName: "Cat on the counter", createdAt: at(NOW - 30_000) });
    expect(hubStatus({ snap: running, sources: [src("s1", "Kitchen")], events: [w], now: NOW }).headline).toBe("Cat on the counter in the Kitchen.");
    const old = { ...w, createdAt: at(NOW - ALERT_WINDOW_MS - 1) };
    expect(hubStatus({ snap: running, sources: [src("s1", "Kitchen")], events: [old], now: NOW }).headline).toBe("All quiet at home.");
  });
});

const CHECKING_HEADLINE = "Unattended fire in the Kitchen?";
const CHECKING_DETAIL = "Started just now. Checking in the cloud before alerting your phones.";

describe("a critical event still pending the cloud (P110)", () => {
  it("alarmFor skips it until it is confirmed", () => {
    expect(alarmFor("s1", [event({ status: "pending" })])).toBeNull();
    expect(alarmFor("s1", [event({ status: "confirmed" })])?.id).toBe("e1");
  });
  it("colours the tile amber, red once confirmed", () => {
    expect(tileAlert("s1", [event({ status: "pending", createdAt: at(NOW - 1000) })], NOW)).toBe("warning");
    expect(tileAlert("s1", [event({ status: "confirmed", createdAt: at(NOW - 1000) })], NOW)).toBe("critical");
  });
  it("the band says Checking, and asks for no answer", () => {
    const s = hubStatus({ snap: running, sources: [src("s1", "Kitchen")], events: [unattended({ status: "pending", createdAt: null })], now: NOW });
    expect(s.tone).toBe("warn");
    expect(s.headline).toBe(CHECKING_HEADLINE);
    expect(s.detail).toBe(CHECKING_DETAIL);
    expect(`${s.headline} ${s.detail}`).not.toMatch(/Answer it/);
  });
  it("an alarm elsewhere outranks a check, and the check is not counted as an alarm", () => {
    const events = [unattended({ id: "p", sourceId: "s2", room: "Hall", status: "pending" }), unattended({ id: "c", createdAt: at(NOW - 60_000) })];
    const s = hubStatus({ snap: running, sources: [src("s1", "Kitchen"), src("s2", "Hall")], events, now: NOW });
    expect(s.tone).toBe("alarm");
    expect(s.headline).toBe("Unattended fire in the Kitchen.");
  });
  it("a check stuck past CHECK_STALE_MS becomes an alarm again (final review: orphaned pending)", () => {
    const stuck = unattended({ status: "pending", createdAt: at(NOW - CHECK_STALE_MS - 1) });
    expect(alarmFor("s1", [stuck], NOW)?.id).toBe("u");
    expect(alarmFor("s1", [stuck])).toBeNull();
    expect(tileAlert("s1", [stuck], NOW)).toBe("critical");
    const s = hubStatus({ snap: running, sources: [src("s1", "Kitchen")], events: [stuck], now: NOW });
    expect(s.tone).toBe("alarm");
    expect(s.detail).toMatch(/Answer it on the Kitchen tile/);
  });
  it("the band names a confirmed alarm over a newer check on the same camera", () => {
    const events = [unattended({ id: "p", status: "pending", createdAt: at(NOW - 1000) }), unattended({ id: "c", ruleName: "Person fallen", createdAt: at(NOW - 60_000) })];
    const s = hubStatus({ snap: running, sources: [src("s1", "Kitchen")], events, now: NOW });
    expect(s).toMatchObject({ tone: "alarm", headline: "Person fallen in the Kitchen." });
  });
});
