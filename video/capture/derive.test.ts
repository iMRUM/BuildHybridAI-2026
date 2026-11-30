import { describe, expect, it } from "vitest";
import { deriveMarks, CAT_LEAVES_AT, type TraceRow } from "./derive";
import { validateMarks } from "./marks";

const hubIdle = "Gemini Nano ready\n0 checks on this laptop · 0 double-checks in the cloud";
const rows: TraceRow[] = [
  { t: 3, hub: hubIdle, main: "Alerts are on for this device.", backup: "Alerts are on for this device." },
  { t: 144, hub: "Living room\nChecking…\n1 check on this laptop · 0 double-checks in the cloud", main: "", backup: "" },
  { t: 145, hub: "Possible fire or smoke in the Living room, and no one has been seen there for 2 minutes.\nOn this laptop\n1 check on this laptop · 0 double-checks in the cloud", main: "", backup: "" },
  { t: 147, hub: "Fire detected in the Living room\nCloud confirmed\n1 check on this laptop · 1 double-check in the cloud", main: "Unattended fire\nFire detected in the Living room", backup: "" },
  { t: 154, hub: "Stop siren\n1 double-check in the cloud", main: "Unattended fire", backup: "" },
  { t: 212, hub: "1 double-check in the cloud", main: "", backup: "New alert: Backup alert: Unattended fire — Living room" },
  { t: 344, hub: "Your rules\nCat on kitchen counter\ncustom", main: "", backup: "" },
  { t: 362, hub: "Cat on kitchen counter · 1 s ago", main: "", backup: "" },
  { t: 505, hub: "Person fallen in the Hallway.\nChecking in the cloud…\n1 double-check in the cloud", main: "", backup: "" },
  { t: 507, hub: "In the Hallway, a person is lying motionless on the floor.\n2 double-checks in the cloud", main: "", backup: "" },
  { t: 509, hub: "2 double-checks in the cloud", main: "", backup: "New alert: Backup alert: Person fallen — Hallway" },
  { t: 522, hub: "", main: "", backup: "Check-in: no answer" },
];
const actions = { t0: 0, hubReady: 2, "source:Living room": 132, "source:Kitchen": 333, ruleTyped: 336, ruleSaved: 343, "source:Hallway": 465, infoOpen: 600, takeEnd: 612 };
const onsets = [150, 363.2, 511, 600];

describe("deriveMarks", () => {
  const m = deriveMarks(rows, actions, onsets);

  it("finds the fire beat in order", () => {
    expect(m.fireTrigger).toBe(144);
    expect(m.fireOnDevice).toBe(145);
    expect(m.fireCloud).toBe(147);
    expect(m.mainAlert).toBe(147);
    expect(m.siren).toBe(150);
    expect(m.escalated).toBe(212);
  });

  it("puts the bark at the first sound after the cat match, and the cat leaving on the clip's schedule", () => {
    expect(m.catMatch).toBe(362);
    expect(m.bark).toBe(363.2);
    expect(m.catGone).toBeCloseTo(333 + CAT_LEAVES_AT, 5);
  });

  it("finds the fall, the spoken question and the no-answer", () => {
    expect(m.fallOnDevice).toBe(505);
    expect(m.fallCloud).toBe(507);
    expect(m.checkinAsk).toBe(511);
    expect(m.checkinNoAnswer).toBe(522);
    expect(m.backupFallAlert).toBe(509);
  });

  it("copies scripted actions", () => {
    expect([m.hubReady, m.ruleTyped, m.ruleSaved, m.infoOpen, m.takeEnd]).toEqual([2, 336, 343, 600, 612]);
  });

  it("accepts the writer's other rule names and the backup's detail-page wording", () => {
    const alt: TraceRow[] = rows.map((r) =>
      r.t === 362 ? { ...r, hub: "Cat on counter · 0 s ago" } : r.t === 509 ? { ...r, backup: "Nobody answered in time, so this came to you." } : r,
    );
    const m3 = deriveMarks(alt, actions, onsets);
    expect(m3.catMatch).toBe(362);
    expect(m3.backupFallAlert).toBe(509);
  });

  it("leaves a mark out when its signal never shows", () => {
    const m2 = deriveMarks(rows.filter((r) => !/Stop siren/.test(r.hub)), actions, []);
    expect(validateMarks(m2)).toContain("missing bark");
  });
});
