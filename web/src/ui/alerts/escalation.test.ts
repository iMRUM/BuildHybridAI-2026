import { describe, expect, it } from "vitest";
import { clockTime, escalationLine, formatRemaining, joinNames, type EscalationInput } from "./escalation";

const base: EscalationInput = {
  severity: "critical",
  ack: null,
  createdAtMs: 0,
  escalatedAtMs: null,
  escalateAfterSec: 60,
  backupNames: ["Dana"],
  viewerRole: "primary",
  escalates: true,
  result: null,
  recipients: null,
  nameOf: { u2: "Dana" },
  viewerUid: "me",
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

describe("escalationLine when nobody was reached (P52)", () => {
  it("says it couldn't reach the backup when no device had alerts on", () => {
    expect(line({ escalatedAtMs: 61_000, result: "no-devices" })).toEqual({ kind: "unreached", who: "Dana", why: "no-devices", count: 1 });
  });

  it("stops saying sending once the backend gave up", () => {
    expect(line({ result: "failed" }, 700_000)).toEqual({ kind: "unreached", who: "Dana", why: "failed", count: 1 });
    expect(line({ result: "failed" })).toEqual({ kind: "unreached", who: "Dana", why: "failed", count: 1 });
  });

  it("tells a backup contact the alert did not reach their phone", () => {
    expect(line({ escalatedAtMs: 61_000, result: "no-devices", viewerRole: "secondary" })).toEqual({ kind: "missed-you", why: "no-devices" });
    expect(line({ result: "failed", viewerRole: "secondary" })).toEqual({ kind: "missed-you", why: "failed" });
  });

  it("still says sent for a sent result and for legacy events without one", () => {
    expect(line({ escalatedAtMs: 61_000, result: "sent" })).toMatchObject({ kind: "sent", who: "Dana" });
    expect(line({ escalatedAtMs: 61_000, result: null })).toMatchObject({ kind: "sent", who: "Dana" });
  });

  it("says no backup when there is none, whatever the result", () => {
    expect(line({ escalatedAtMs: 61_000, result: "no-devices", backupNames: [] })).toEqual({ kind: "no-backup" });
  });

  it("names several backups together", () => {
    expect(line({ escalatedAtMs: 61_000, result: "no-devices", backupNames: ["Dana", "Sam"] })).toMatchObject({
      kind: "unreached",
      who: "your backup contacts",
    });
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

describe("escalationLine per recipient (P60)", () => {
  const at = { escalatedAtMs: 61_000, result: "sent" as const, backupNames: ["Dana", "Sam"], nameOf: { u2: "Dana", u3: "Sam" } };
  it("names who got it and who didn't", () => {
    expect(line({ ...at, recipients: { u2: "sent", u3: "no-devices" } })).toEqual({
      kind: "partial",
      sentTo: "Dana",
      at: clockTime(61_000),
      missed: [{ who: "Sam", why: "no-devices", count: 1 }],
    });
  });

  it("names everyone when all were reached", () => {
    expect(line({ ...at, recipients: { u2: "sent", u3: "sent" } })).toMatchObject({ kind: "sent", who: "Dana and Sam" });
  });

  it("names everyone when nobody was reached", () => {
    expect(line({ ...at, result: "no-devices", recipients: { u2: "no-devices", u3: "no-devices" } })).toEqual({
      kind: "unreached",
      who: "Dana and Sam",
      why: "no-devices",
      count: 2,
    });
    expect(line({ ...at, result: "sent", recipients: { u2: "failed", u3: "no-devices" } })).toMatchObject({
      kind: "unreached",
      why: "failed",
    });
  });

  it("lists names alphabetically, not in uid order (P64)", () => {
    const nameOf = { a: "Sam", b: "dana", c: "Lee", d: "", e: "Lee" };
    expect(line({ ...at, nameOf, recipients: { a: "sent", b: "sent", c: "sent" } })).toMatchObject({
      kind: "sent",
      who: "dana, Lee and Sam",
    });
    expect(line({ ...at, nameOf, recipients: { a: "sent", d: "sent", b: "sent" } })).toMatchObject({
      kind: "sent",
      who: "dana, Sam and a backup contact",
    });
    expect(line({ ...at, nameOf, result: "no-devices", recipients: { a: "no-devices", b: "no-devices" } })).toMatchObject({
      kind: "unreached",
      who: "dana and Sam",
    });
    expect(
      line({ ...at, nameOf, recipients: { a: "sent", c: "no-devices", b: "no-devices", e: "no-devices" } }),
    ).toMatchObject({
      kind: "partial",
      sentTo: "Sam",
      missed: [{ who: "dana, Lee and Lee", why: "no-devices", count: 3 }],
    });
  });

  it("groups missed backups by reason", () => {
    expect(
      line({ ...at, nameOf: { u2: "Dana", u3: "Sam", u4: "Lee" }, recipients: { u2: "sent", u3: "no-devices", u4: "failed" } }),
    ).toMatchObject({
      kind: "partial",
      missed: [
        { who: "Sam", why: "no-devices", count: 1 },
        { who: "Lee", why: "failed", count: 1 },
      ],
    });
  });

  it("reads an unknown or unnamed recipient as a backup contact", () => {
    expect(line({ ...at, nameOf: { u2: "" }, recipients: { u2: "sent", gone: "no-devices" } })).toMatchObject({
      kind: "partial",
      sentTo: "a backup contact",
      missed: [{ who: "a backup contact" }],
    });
  });

  it("a backup viewer sees their own outcome", () => {
    const sec = { ...at, viewerRole: "secondary" as const, viewerUid: "u2", nameOf: { u3: "Sam" } };
    expect(line({ ...sec, recipients: { u2: "sent", u3: "failed" } })).toEqual({ kind: "came-to-you" });
    expect(line({ ...sec, recipients: { u2: "no-devices", u3: "sent" } })).toEqual({ kind: "missed-you", why: "no-devices" });
  });

  it("never tells a backup who was not tried that it came to them", () => {
    const sec = { ...at, viewerRole: "secondary" as const, viewerUid: "late", nameOf: { u2: "Dana" } };
    expect(line({ ...sec, recipients: { u2: "sent" } })).toEqual({ kind: "none" });
  });

  it("an empty map reads as before", () => {
    expect(line({ ...at, recipients: {} })).toMatchObject({ kind: "sent", who: "your backup contacts" });
  });

  it("says no backup for a failed give-up with no backups (P52 minor)", () => {
    expect(line({ result: "failed", backupNames: [], nameOf: {} })).toEqual({ kind: "no-backup" });
  });
});

describe("joinNames", () => {
  it("joins with commas and 'and', and counts unnamed ones", () => {
    expect(joinNames(["Dana"])).toBe("Dana");
    expect(joinNames(["Dana", "Sam", "Lee"])).toBe("Dana, Sam and Lee");
    expect(joinNames([""])).toBe("a backup contact");
    expect(joinNames(["", ""])).toBe("2 backup contacts");
    expect(joinNames(["Dana", ""])).toBe("Dana and a backup contact");
  });
});
