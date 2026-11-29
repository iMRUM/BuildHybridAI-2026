import { beforeEach, describe, expect, it } from "vitest";
import type { Source } from "../rules/model";
import { event } from "../ui/hub/fixtures.test-util";
import { DEMO_SOURCES } from "./catalog";
import { checklistComplete, checklistRows, type ChecklistInput } from "./checklist";
import { resetDemoClips } from "./clips";

const src = (id: string): Source => DEMO_SOURCES.find((s) => s.id === id)!;
const base = (p: Partial<ChecklistInput> = {}): ChecklistInput => ({
  sources: [src("demo-living"), src("demo-counter")],
  events: [],
  nano: false,
  cloudVision: false,
  detailsOpened: false,
  ...p,
});

beforeEach(() => resetDemoClips());

describe("checklistRows", () => {
  it("rows in order", () => {
    const rows = checklistRows(base());
    expect(rows.map((r) => r.kind)).toEqual(["checks", "camera", "camera", "details"]);
    const cams = rows.filter((r) => r.kind === "camera");
    expect(cams.map((r) => [r.title, r.room])).toEqual([
      ["Unattended fire", "Living room"],
      ["Cat on the counter", "Kitchen"],
    ]);
  });

  it("checks row done with nano or consent", () => {
    expect(checklistRows(base({ nano: true }))[0]).toEqual({ kind: "checks", state: "done", nano: true });
    expect(checklistRows(base({ cloudVision: true }))[0]).toEqual({ kind: "checks", state: "done", nano: false });
    expect(checklistRows(base())[0]).toEqual({ kind: "checks", state: "waiting", nano: false });
  });

  it("camera ticks on its first event", () => {
    const rows = checklistRows(base({ events: [event({ sourceId: "demo-living" })] }));
    const cams = rows.filter((r) => r.kind === "camera");
    expect(cams.map((r) => r.state)).toEqual(["done", "waiting"]);
  });

  it("only confirmed events tick (review: dismissed and pending do not)", () => {
    const rows = checklistRows(
      base({
        sources: [src("demo-living"), src("demo-waves-calm")],
        events: [event({ sourceId: "demo-living", status: "pending" }), event({ sourceId: "demo-waves-calm", status: "dismissed" })],
      }),
    );
    expect(rows.filter((r) => r.kind === "camera").map((r) => r.state)).toEqual(["waiting", "quiet"]);
  });

  it("a latched source stays fired without its event (review: newest-50 window)", () => {
    const rows = checklistRows(base({ fired: new Set(["demo-living"]) }));
    expect(rows[1]).toMatchObject({ sourceId: "demo-living", state: "done" });
  });

  it("calm camera alerting is shown, not ticked", () => {
    const calm = base({ sources: [src("demo-waves-calm")] });
    expect(checklistRows(calm)[1]).toMatchObject({ kind: "camera", state: "quiet" });
    const alerted = { ...calm, events: [event({ sourceId: "demo-waves-calm" })] };
    expect(checklistRows(alerted)[1]).toMatchObject({ kind: "camera", state: "alerted" });
  });

  it("clipless camera is excluded from completion", () => {
    const input = base({ sources: [src("demo-living"), src("demo-lab")], cloudVision: true, detailsOpened: true, events: [event({ sourceId: "demo-living" })] });
    const rows = checklistRows(input);
    expect(rows[2]).toMatchObject({ kind: "camera", sourceId: "demo-lab", state: "no-clip" });
    expect(checklistComplete(rows)).toBe(true);
  });

  it("own camera gets no row", () => {
    const own: Source = { ...src("demo-living"), id: "cam-1", name: "My camera" };
    const rows = checklistRows(base({ sources: [own] }));
    expect(rows.map((r) => r.kind)).toEqual(["checks", "details"]);
  });

  it("complete only when all required rows done", () => {
    const fired = [event({ sourceId: "demo-living" }), event({ sourceId: "demo-counter" })];
    expect(checklistComplete(checklistRows(base({ nano: true, events: fired })))).toBe(false);
    expect(checklistComplete(checklistRows(base({ nano: true, events: fired, detailsOpened: true })))).toBe(true);
    expect(checklistComplete(checklistRows(base({ events: fired, detailsOpened: true })))).toBe(false);
  });
});
