import { describe, expect, it } from "vitest";
import { HttpsError } from "firebase-functions/v2/https";
import { buildTestEmail, takeSlot, TestEmailError, toTestEmailHttpsError } from "./testEmail.js";

const T = 1_800_000_000_000;
const DAY = 86_400_000;

describe("takeSlot", () => {
  it("gives the first slot", () => {
    expect(takeSlot([], null, T)).toEqual({ ok: true, sent: [T] });
  });
  it("refuses within a minute of the last attempt, saying how long to wait", () => {
    expect(takeSlot([T - 30_000], T - 30_000, T)).toEqual({ ok: false, reason: "too-soon", retryAfterSec: 30 });
  });
  it("refuses a sixth email within 24 hours", () => {
    const sent = [T - 7_200_000, T - 6_000_000, T - 5_000_000, T - 4_000_000, T - 3_000_000];
    expect(takeSlot(sent, T - 3_000_000, T)).toEqual({ ok: false, reason: "daily-limit" });
  });
  it("drops entries exactly 24 hours old", () => {
    const sent = [T - DAY, T - 6_000_000, T - 5_000_000, T - 4_000_000, T - 3_000_000];
    const r = takeSlot(sent, T - 3_000_000, T);
    expect(r).toEqual({ ok: true, sent: [T - 6_000_000, T - 5_000_000, T - 4_000_000, T - 3_000_000, T] });
  });
  it("keeps the cooldown after a refunded failure", () => {
    expect(takeSlot([], T - 10_000, T)).toEqual({ ok: false, reason: "too-soon", retryAfterSec: 50 });
  });
  it("allows again once the minute has passed", () => {
    expect(takeSlot([T - 60_000], T - 60_000, T)).toEqual({ ok: true, sent: [T - 60_000, T] });
  });
});

describe("buildTestEmail", () => {
  it("says it works and when a primary gets alerts", () => {
    const m = buildTestEmail("a@example.com", { alertsOn: true, role: "primary" });
    expect(m.to).toBe("a@example.com");
    expect(m.subject).toBe("Hearthguard test email");
    expect(m.text).toContain("If you can read this, alert emails reach you.");
    expect(m.text).toContain("when the hub confirms an alert");
    expect(m.text).toContain("mark it Not spam");
    expect(m.text).toContain("https://hearthguard-2026.web.app/household");
    expect(m.html).toContain('href="https://hearthguard-2026.web.app/household"');
  });
  it("tells a member with alerts off how to turn them on", () => {
    const m = buildTestEmail("a@example.com", { alertsOn: false, role: "primary" });
    expect(m.text).toContain('Turn on "Email me alerts" in People');
    expect(m.text).not.toContain("when the hub confirms");
  });
  it("names the backup's trigger", () => {
    const m = buildTestEmail("a@example.com", { alertsOn: true, role: "secondary" });
    expect(m.text).toContain("when nobody answers a critical alert in time");
  });
  it("escapes the html", () => {
    const m = buildTestEmail("a@example.com", { alertsOn: false, role: "primary" });
    expect(m.html).toContain("&quot;Email me alerts&quot;");
    expect(m.html).not.toContain('"Email me alerts"');
  });
});

describe("toTestEmailHttpsError", () => {
  it("maps too-soon to resource-exhausted with the wait", () => {
    const e = toTestEmailHttpsError(new TestEmailError("too-soon", 42)) as HttpsError;
    expect(e).toBeInstanceOf(HttpsError);
    expect(e.code).toBe("resource-exhausted");
    expect(e.message).toBe("too-soon");
    expect(e.details).toEqual({ retryAfterSec: 42 });
  });
  it.each([
    ["unauthenticated", "unauthenticated"],
    ["guest", "permission-denied"],
    ["not-member", "permission-denied"],
    ["bad-request", "invalid-argument"],
    ["no-verified-email", "failed-precondition"],
    ["email-off", "unavailable"],
    ["daily-limit", "resource-exhausted"],
    ["send-failed", "internal"],
  ] as const)("maps %s to %s", (reason, code) => {
    const e = toTestEmailHttpsError(new TestEmailError(reason)) as HttpsError;
    expect(e.code).toBe(code);
    expect(e.message).toBe(reason);
  });
  it("passes other errors through", () => {
    const err = new Error("x");
    expect(toTestEmailHttpsError(err)).toBe(err);
  });
});
