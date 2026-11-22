import { Timestamp } from "firebase/firestore";
import { describe, expect, it } from "vitest";
import type { EventDoc } from "../../rules/model";
import { compactLog, escalationOutcome, escalationReach, estimateTokens, eventStatusWords, reachCounts } from "./compact";
import { demoEvents } from "./fixtures";

const NOW = Date.UTC(2026, 10, 21, 18, 0);
const opts = { now: NOW, timeZone: "UTC" };

describe("compactLog", () => {
  it("tallies the demo log", () => {
    const log = compactLog(demoEvents(NOW), opts);
    expect(log.total).toBe(7);
    expect(log.text).toContain("Window: 7 events: 6 real, 1 false alarm avoided.");
    expect(log.text).toContain("Real events by room: Kitchen 4, Hallway 1, Nursery 1.");
    expect(log.text).toContain("Real events by type: Cat on counter 3, Baby crying 1, Person fallen 1, Unattended fire 1.");
    expect(log.text).toContain("False alarms avoided (the cloud check found nothing; not real): Unattended fire in the Kitchen at 13:00.");
    expect(log.text).toContain("Escalated to backup contacts: 1. Not acknowledged: 2.");
  });

  it("merges repeats", () => {
    const log = compactLog(demoEvents(NOW), opts);
    expect(log.text).toContain("Cat on counter ×3 · Kitchen");
    expect(log.shown).toBe(7);
    expect(log.omitted).toBe(0);
  });

  it("puts newest lines first with 24 h times", () => {
    const log = compactLog(demoEvents(NOW), opts);
    const baby = log.text.indexOf("17:00 · Nursery · Baby crying");
    const fall = log.text.indexOf("16:00 · Hallway · Person fallen");
    expect(baby).toBeGreaterThan(-1);
    expect(fall).toBeGreaterThan(baby);
  });

  it("empty", () => {
    const log = compactLog([], opts);
    expect(log.total).toBe(0);
    expect(log.text).toContain("Window: 0 events.");
  });

  it("pending createdAt counts as now", () => {
    const [e] = demoEvents(NOW);
    const log = compactLog([{ ...e, createdAt: null }], opts);
    expect(log.text).toContain("18:00 · Nursery · Baby crying");
  });

  it("trims oldest non-critical first", () => {
    const events: EventDoc[] = Array.from({ length: 500 }, (_, i) => ({
      ...demoEvents(NOW)[0],
      id: `g${i}`,
      room: `Room ${i}`,
      severity: i === 499 ? ("critical" as const) : ("warning" as const),
      createdAt: Timestamp.fromMillis(NOW - i * 60_000),
    }));
    const log = compactLog(events, { ...opts, budget: 600 });
    expect(estimateTokens(log.text)).toBeLessThanOrEqual(600);
    expect(log.total).toBe(500);
    expect(log.omitted).toBeGreaterThan(0);
    expect(log.text).toContain(`${log.omitted} earlier events not shown.`);
    expect(log.text).toContain("Room 499 ·"); // the oldest event is critical and kept
    expect(log.text).not.toContain("Room 498 ·");
  });
});

describe("compactLog lines (P56)", () => {
  it("numbers shown lines and returns them as data", () => {
    const log = compactLog(demoEvents(NOW), opts);
    const numbered = log.text.split("\n").filter((l) => /^\[\d+\] /.test(l));
    expect(numbered.length).toBe(log.lines.length);
    expect(log.lines.map((l) => l.n)).toEqual(log.lines.map((_, i) => i + 1));
    expect(numbered[0]).toMatch(/^\[1\] 17:00 · Nursery · Baby crying/);
    const cat = log.lines.find((l) => l.count > 1)!;
    expect(cat).toMatchObject({ ruleName: "Cat on counter", room: "Kitchen", count: 3, falseAlarm: false });
    expect(cat.firstAt).toBeLessThan(cat.lastAt);
    const fa = log.lines.find((l) => l.falseAlarm)!;
    expect(fa).toMatchObject({ dismissed: true, room: "Kitchen" });
  });

  it("a trimmed log only lists shown lines", () => {
    const events: EventDoc[] = Array.from({ length: 200 }, (_, i) => ({
      ...demoEvents(NOW)[0],
      id: `g${i}`,
      room: `Room ${i}`,
      createdAt: Timestamp.fromMillis(NOW - i * 60_000),
    }));
    const log = compactLog(events, { ...opts, budget: 600 });
    expect(log.omitted).toBeGreaterThan(0);
    expect(log.lines.length).toBe(log.text.split("\n").filter((l) => /^\[\d+\] /.test(l)).length);
    expect(log.lines.length).toBeLessThan(200);
  });

  it("header counts", () => {
    const log = compactLog(demoEvents(NOW), opts);
    expect(log.header).toEqual({
      total: 7,
      real: 6,
      falseAlarms: 1,
      unacked: 2,
      escalated: 1,
      unreached: 0,
      partial: 0,
      byType: [["Cat on counter", 3], ["Baby crying", 1], ["Person fallen", 1], ["Unattended fire", 1]],
      falseAlarmList: ["Unattended fire in the Kitchen at 13:00"],
    });
    expect(compactLog([], opts).header).toEqual({ total: 0, real: 0, falseAlarms: 0, unacked: 0, escalated: 0, unreached: 0, partial: 0, byType: [], falseAlarmList: [] });
  });
});

describe("eventStatusWords", () => {
  const [, fall, fire, dismissed] = demoEvents(NOW);
  it("dismissed is a false alarm avoided", () => {
    expect(eventStatusWords(dismissed)).toContain("false alarm avoided");
  });
  it("escalated, unacknowledged fire", () => {
    const w = eventStatusWords(fire);
    expect(w).toContain("escalated to backup contacts");
    expect(w).toContain("not acknowledged");
  });
  it("acknowledged fall", () => {
    expect(eventStatusWords(fall)).toContain("acknowledged");
    expect(eventStatusWords(fall)).not.toContain("not acknowledged");
  });
});

describe("escalation outcome (P59)", () => {
  const [, , fire] = demoEvents(NOW);
  const at = Timestamp.fromMillis(NOW - 60_000);
  const sent: EventDoc = { ...fire, id: "sent", escalationResult: "sent" };
  const noDevices: EventDoc = { ...fire, id: "nodev", escalationResult: "no-devices" };
  const failed: EventDoc = { ...fire, id: "failed", escalatedAt: null, escalationResult: "failed" };
  const preP52: EventDoc = { ...fire, id: "pre", escalatedAt: at };
  const nullResult: EventDoc = { ...fire, id: "null", escalatedAt: at, escalationResult: null };
  const none: EventDoc = { ...fire, id: "none", escalatedAt: null };
  const unreachedFalseAlarm: EventDoc = { ...noDevices, id: "fa", ack: { by: "owner", at, kind: "false_alarm" } };

  it("decides from escalationResult, falling back to escalatedAt", () => {
    expect(escalationOutcome(sent)).toBe("escalated");
    expect(escalationOutcome(preP52)).toBe("escalated");
    expect(escalationOutcome(nullResult)).toBe("escalated");
    expect(escalationOutcome(noDevices)).toBe("unreached");
    expect(escalationOutcome(failed)).toBe("unreached");
    expect(escalationOutcome(none)).toBeNull();
  });

  it("status words never say escalated when nobody was reached", () => {
    for (const e of [noDevices, failed]) {
      const w = eventStatusWords(e);
      expect(w).toContain("couldn't reach backup contacts");
      expect(w).not.toContain("escalated to backup contacts");
    }
    expect(eventStatusWords(sent)).toContain("escalated to backup contacts");
    expect(eventStatusWords(preP52)).toContain("escalated to backup contacts");
  });

  it("counts unreached apart from escalated, real events only", () => {
    const log = compactLog([sent, noDevices, failed, preP52, unreachedFalseAlarm], opts);
    expect(log.header.escalated).toBe(2);
    expect(log.header.unreached).toBe(2);
    expect(log.text).toContain("Escalated to backup contacts: 2. Couldn't reach backup contacts: 2. Not acknowledged:");
  });

  it("omits the unreached sentence when there are none", () => {
    expect(compactLog(demoEvents(NOW), opts).text).not.toContain("Couldn't reach");
  });
});

describe("partial reach (P65)", () => {
  const [, , fire] = demoEvents(NOW);
  const at = Timestamp.fromMillis(NOW - 60_000);
  const base: EventDoc = { ...fire, escalatedAt: at, escalationResult: "sent" };
  const partial: EventDoc = { ...base, id: "partial", escalationRecipients: { u1: "sent", u2: "no-devices" } };
  const allSent: EventDoc = { ...base, id: "all", escalationRecipients: { u1: "sent", u2: "sent" } };
  const noneReached: EventDoc = { ...base, id: "noneR", escalationRecipients: { u1: "failed", u2: "no-devices" } };
  const emptyMap: EventDoc = { ...base, id: "empty", escalationRecipients: {} };
  const nullMap: EventDoc = { ...base, id: "nullmap", escalationRecipients: null };
  const partialFalseAlarm: EventDoc = { ...partial, id: "pfa", ack: { by: "owner", at, kind: "false_alarm" } };

  it("decides from the recipients map when there is one", () => {
    expect(escalationOutcome(partial)).toBe("partial");
    expect(reachCounts(partial)).toEqual({ reached: 1, total: 2 });
    expect(escalationOutcome(allSent)).toBe("escalated");
    expect(escalationOutcome(noneReached)).toBe("unreached");
  });

  it("computes outcome and counts together (P67)", () => {
    expect(escalationReach(partial)).toEqual({ outcome: "partial", counts: { reached: 1, total: 2 } });
    expect(escalationReach(nullMap)).toEqual({ outcome: "escalated", counts: null });
    expect(escalationReach({ ...base, escalatedAt: null, escalationResult: undefined })).toBeNull();
  });

  it("falls back to P59 without a map", () => {
    expect(reachCounts(emptyMap)).toBeNull();
    expect(reachCounts(nullMap)).toBeNull();
    expect(escalationOutcome(emptyMap)).toBe("escalated");
    expect(escalationOutcome(nullMap)).toBe("escalated");
  });

  it("status words never call partial reach escalated", () => {
    const w = eventStatusWords(partial);
    expect(w).toContain("reached 1 of 2 backup contacts");
    expect(w).not.toContain("escalated to backup contacts");
    expect(eventStatusWords(allSent)).toContain("escalated to backup contacts");
    expect(eventStatusWords(noneReached)).toContain("couldn't reach backup contacts");
  });

  it("tallies partial apart, real events only", () => {
    const log = compactLog([partial, allSent, noneReached, partialFalseAlarm], opts);
    expect(log.header.escalated).toBe(1);
    expect(log.header.partial).toBe(1);
    expect(log.header.unreached).toBe(1);
    expect(log.text).toContain("Escalated to backup contacts: 1. Partly reached backup contacts: 1. Couldn't reach backup contacts: 1.");
  });

  it("omits the partial sentence when there are none", () => {
    expect(compactLog([allSent], opts).text).not.toContain("Partly reached");
  });
});
