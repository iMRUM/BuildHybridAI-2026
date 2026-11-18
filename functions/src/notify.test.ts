import { describe, expect, it } from "vitest";
import {
  buildMessage,
  DEAD_TOKEN_CODES,
  primaryUids,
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
