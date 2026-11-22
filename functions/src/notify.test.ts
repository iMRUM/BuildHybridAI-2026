import { describe, expect, it } from "vitest";
import {
  recipientResults,
  buildEscalationMessage,
  buildMessage,
  DEAD_TOKEN_CODES,
  escalateNow,
  primaryUids,
  secondaryUids,
  shouldEscalate,
  shouldNotify,
  throwIfUnsettled,
  type EventLike,
} from "./notify.js";

const base: EventLike = {
  status: "confirmed",
  actions: [{ type: "push" }],
  notifiedAt: null,
  ruleName: "Unattended fire",
  room: "Kitchen",
  alertText: "Smoke near the stove",
};

describe("shouldNotify", () => {
  it("is true for a confirmed push event not yet notified", () => {
    expect(shouldNotify({ ...base })).toBe(true);
  });
  it("is false for pending", () => {
    expect(shouldNotify({ ...base, status: "pending" })).toBe(false);
  });
  it("is false for dismissed", () => {
    expect(shouldNotify({ ...base, status: "dismissed" })).toBe(false);
  });
  it("is false without a push action", () => {
    expect(shouldNotify({ ...base, actions: [{ type: "sound" }] })).toBe(false);
  });
  it("is false when notifiedAt is set", () => {
    expect(shouldNotify({ ...base, notifiedAt: { seconds: 1 } })).toBe(false);
  });
  it("is false for undefined", () => {
    expect(shouldNotify(undefined)).toBe(false);
  });
});

describe("buildMessage", () => {
  const m = buildMessage(base, "h1", "e1", ["a", "b"]);
  it("targets the given tokens", () => {
    expect(m.tokens).toEqual(["a", "b"]);
  });
  it("builds a text-only webpush notification", () => {
    const n = m.webpush!.notification!;
    expect(n.title).toBe("Unattended fire — Kitchen");
    expect(n.body).toBe("Smoke near the stove");
    expect(n.tag).toBe("e1");
    expect("image" in n).toBe(false);
    expect(n.icon).toBe("https://hearthguard-2026.web.app/icons/icon-192.png");
  });
  it("links to the alert page", () => {
    expect(m.webpush!.fcmOptions!.link).toBe("https://hearthguard-2026.web.app/alerts/h1/e1");
  });
  it("carries hid and eventId as data", () => {
    expect(m.data).toEqual({ hid: "h1", eventId: "e1" });
  });
  it("falls back to ruleName when alertText is null", () => {
    const m2 = buildMessage({ ...base, alertText: null }, "h1", "e1", ["a"]);
    expect(m2.webpush!.notification!.body).toBe("Unattended fire");
  });
});

describe("DEAD_TOKEN_CODES", () => {
  it("prunes only never-valid tokens, not bad payloads", () => {
    expect(DEAD_TOKEN_CODES).toEqual([
      "messaging/registration-token-not-registered",
      "messaging/invalid-registration-token",
    ]);
    expect(DEAD_TOKEN_CODES).not.toContain("messaging/invalid-argument");
  });
});

describe("primaryUids", () => {
  it("returns primary and owner members", () => {
    expect(primaryUids({ a: "primary", b: "secondary", c: "owner" })).toEqual(["a", "c"]);
  });
  it("returns [] for undefined", () => {
    expect(primaryUids(undefined)).toEqual([]);
  });
});

describe("throwIfUnsettled", () => {
  it("throws on claimed-elsewhere so the trigger keeps retrying", () => {
    expect(() => throwIfUnsettled("claimed-elsewhere")).toThrow();
  });
  it("does not throw on settled results", () => {
    for (const r of ["sent", "no-devices", "already-sent", "skipped"] as const) {
      expect(() => throwIfUnsettled(r)).not.toThrow();
    }
  });
});

describe("secondaryUids", () => {
  it("returns only secondaries", () => {
    expect(secondaryUids({ a: "primary", b: "secondary", c: "owner" })).toEqual(["b"]);
  });
  it("returns [] for undefined", () => {
    expect(secondaryUids(undefined)).toEqual([]);
  });
});

describe("shouldEscalate", () => {
  const esc = {
    ...base,
    actions: [{ type: "escalate" }],
    ack: null,
    escalatedAt: null,
  };
  it("is true for confirmed + escalate, unacked, not yet escalated", () => {
    expect(shouldEscalate({ ...esc })).toBe(true);
  });
  it("is false for pending", () => {
    expect(shouldEscalate({ ...esc, status: "pending" })).toBe(false);
  });
  it("is false for dismissed", () => {
    expect(shouldEscalate({ ...esc, status: "dismissed" })).toBe(false);
  });
  it("is false when ack is set", () => {
    expect(shouldEscalate({ ...esc, ack: { by: "u1" } })).toBe(false);
  });
  it("is false when escalatedAt is set", () => {
    expect(shouldEscalate({ ...esc, escalatedAt: { seconds: 1 } })).toBe(false);
  });
  it("is false without an escalate action", () => {
    expect(shouldEscalate({ ...esc, actions: [{ type: "push" }] })).toBe(false);
  });
  it("is false for undefined", () => {
    expect(shouldEscalate(undefined)).toBe(false);
  });
});

describe("buildEscalationMessage", () => {
  const m = buildEscalationMessage({ ...base }, "h1", "e1", ["t"], 60);
  it("has the backup title and wait-time body", () => {
    expect(m.webpush?.notification?.title).toBe("Backup alert: Unattended fire — Kitchen");
    expect(m.webpush?.notification?.body).toBe("No one has responded for 60 s. Smoke near the stove");
  });
  it("links to the alert and tags by event", () => {
    expect(m.webpush?.fcmOptions?.link?.endsWith("/alerts/h1/e1")).toBe(true);
    expect(m.webpush?.notification?.tag).toBe("e1");
    expect(m.tokens).toEqual(["t"]);
  });
  it("falls back to the rule name without alertText", () => {
    const n = buildEscalationMessage({ ...base, alertText: null }, "h1", "e1", ["t"], 30);
    expect(n.webpush?.notification?.body).toBe("No one has responded for 30 s. Unattended fire");
  });
});

describe("voice check-in (P34)", () => {
  const esc = { ...base, actions: [{ type: "escalate" }], ack: null, escalatedAt: null };
  const withCheckin = (outcome: string) => ({ ...esc, checkin: { outcome } });

  it("shouldEscalate is false once the person said they are OK", () => {
    expect(shouldEscalate(withCheckin("ok"))).toBe(false);
    expect(shouldEscalate(withCheckin("no-answer"))).toBe(true);
    expect(shouldEscalate({ ...esc, checkin: null })).toBe(true);
  });

  it("escalateNow is true only for needs-help or no-answer on an escalatable event", () => {
    expect(escalateNow(withCheckin("needs-help"))).toBe(true);
    expect(escalateNow(withCheckin("no-answer"))).toBe(true);
    expect(escalateNow(withCheckin("ok"))).toBe(false);
    expect(escalateNow({ ...esc })).toBe(false);
    expect(escalateNow({ ...esc, checkin: null })).toBe(false);
    expect(escalateNow({ ...withCheckin("needs-help"), ack: { by: "u1" } })).toBe(false);
    expect(escalateNow({ ...withCheckin("no-answer"), escalatedAt: { seconds: 1 } })).toBe(false);
    expect(escalateNow({ ...withCheckin("needs-help"), actions: [{ type: "push" }] })).toBe(false);
    expect(escalateNow(undefined)).toBe(false);
  });

  it("the backup push says why it came early", () => {
    const help = buildEscalationMessage(withCheckin("needs-help"), "h1", "e1", ["t"], 0);
    expect(help.webpush?.notification?.body).toBe("Asked for help at the voice check-in. Smoke near the stove");
    const none = buildEscalationMessage(withCheckin("no-answer"), "h1", "e1", ["t"], 0);
    expect(none.webpush?.notification?.body).toBe("No answer to the voice check-in. Smoke near the stove");
  });
});

describe("recipientResults (P60)", () => {
  it("is sent if any phone succeeded, failed if all failed, no-devices without a phone", () => {
    expect(
      recipientResults(
        ["a", "b", "c"],
        [{ uid: "a" }, { uid: "a" }, { uid: "b" }],
        [{ success: false }, { success: true }, { success: false }],
      ),
    ).toEqual({ a: "sent", b: "failed", c: "no-devices" });
  });

  it("is empty with no recipients", () => {
    expect(recipientResults([], [], [])).toEqual({});
  });
});
