import { describe, expect, it } from "vitest";
import { clockTime, escalationLine, formatRemaining, type EscalationInput } from "./escalation";

const base: EscalationInput = {
  severity: "critical",
  ack: null,
  createdAtMs: 0,
  escalatedAtMs: null,
  escalateAfterSec: 60,
  backupNames: ["Dana"],
  viewerRole: "primary",
  escalates: true,
};
const line = (over: Partial<EscalationInput>, now = 18_000) => escalationLine({ ...base, ...over }, now);

describe("escalationLine", () => {
  it("is none for a warning", () => {
    expect(line({ severity: "warning" })).toEqual({ kind: "none" });
  });

  it("is none once acknowledged", () => {
    expect(line({ ack: { kind: "seen", by: "u1", at: null } as never })).toEqual({ kind: "none" });
  });

  it("counts down to the one backup contact", () => {
    expect(line({})).toEqual({ kind: "countdown", who: "Dana", remaining: "0:42" });
  });

  it("shows the full delay while createdAt is pending", () => {
    expect(line({ createdAtMs: null })).toEqual({ kind: "countdown", who: "Dana", remaining: "1:00" });
  });

  it("says sending at and past the deadline, never a negative time", () => {
    expect(line({}, 60_000)).toEqual({ kind: "sending", who: "Dana" });
    expect(line({}, 200_000)).toEqual({ kind: "sending", who: "Dana" });
  });

  it("says sent once escalated", () => {
    const at = new Date(2026, 10, 21, 22, 3).getTime();
    const r = line({ escalatedAtMs: at });
    expect(r).toEqual({ kind: "sent", who: "Dana", at: clockTime(at) });
  });

  it("is none when the backend will not escalate this event", () => {
    expect(line({ escalates: false })).toEqual({ kind: "none" });
  });

  it("is none once the event is older than the backend's one-hour window", () => {
    expect(line({}, 3_600_001)).toEqual({ kind: "none" });
  });

  it("never says sent when the household has no backup contact", () => {
    expect(line({ backupNames: [], escalatedAtMs: 61_000 })).toEqual({ kind: "no-backup" });
  });

  it("tells a backup contact the alert comes to them, not to themself", () => {
    expect(line({ viewerRole: "secondary", backupNames: [] })).toEqual({ kind: "to-you", remaining: "0:42" });
    expect(line({ viewerRole: "secondary", backupNames: [] }, 60_000)).toEqual({ kind: "to-you-sending" });
  });

  it("tells a backup contact it came to them", () => {
    expect(line({ escalatedAtMs: 61_000, viewerRole: "secondary" })).toEqual({ kind: "came-to-you" });
  });

  it("says no backup when the household has none", () => {
    expect(line({ backupNames: [] })).toEqual({ kind: "no-backup" });
  });

  it("falls back for an unnamed backup and for several", () => {
    expect(line({ backupNames: [""] })).toMatchObject({ who: "your backup contact" });
    expect(line({ backupNames: ["Dana", "Sam"] })).toMatchObject({ who: "your backup contacts" });
  });
});

describe("clockTime", () => {
  it("has no leading zero on the hour (05:03 PM reads oddly on a 12-hour phone)", () => {
    expect(clockTime(new Date(2026, 10, 21, 5, 3).getTime())).not.toMatch(/^0/);
    expect(clockTime(new Date(2026, 10, 21, 5, 3).getTime())).toContain("03");
  });
});

describe("formatRemaining", () => {
  it("rounds up to whole seconds as m:ss and clamps at zero", () => {
    expect(formatRemaining(41_001)).toBe("0:42");
    expect(formatRemaining(-5)).toBe("0:00");
    expect(formatRemaining(125_000)).toBe("2:05");
  });
});
