import { describe, expect, it } from "vitest";
import { buildEmail, emailEligible } from "./email.js";
import type { EscalationLike } from "./notify.js";

const base: EscalationLike = {
  status: "confirmed",
  actions: [{ type: "push" }, { type: "escalate" }],
  notifiedAt: null,
  ruleName: "Unattended fire",
  room: "Kitchen",
  alertText: "Smoke near the stove",
  ack: null,
  escalatedAt: null,
};

describe("emailEligible primary", () => {
  it("is true for a confirmed push event", () => {
    expect(emailEligible("primary", base)).toBe(true);
  });
  it("ignores the push stamp, so a push that landed first does not stop the email", () => {
    expect(emailEligible("primary", { ...base, notifiedAt: { seconds: 1 } })).toBe(true);
  });
  it("is false for pending", () => {
    expect(emailEligible("primary", { ...base, status: "pending" })).toBe(false);
  });
  it("is false without a push action", () => {
    expect(emailEligible("primary", { ...base, actions: [{ type: "escalate" }] })).toBe(false);
  });
  it("is false for undefined", () => {
    expect(emailEligible("primary", undefined)).toBe(false);
  });
  it("is false once someone acknowledged it (a late retry must not email a handled alert)", () => {
    expect(emailEligible("primary", { ...base, ack: { by: "u1" } })).toBe(false);
  });
});

describe("emailEligible escalation", () => {
  it("is true for a confirmed, unacknowledged escalate event", () => {
    expect(emailEligible("escalation", base)).toBe(true);
  });
  it("ignores the escalation push stamp", () => {
    expect(emailEligible("escalation", { ...base, escalatedAt: { seconds: 1 } })).toBe(true);
  });
  it("is false once acknowledged", () => {
    expect(emailEligible("escalation", { ...base, ack: { by: "u1" } })).toBe(false);
  });
  it("is false when the check-in said they are fine", () => {
    expect(emailEligible("escalation", { ...base, checkin: { outcome: "ok" } })).toBe(false);
  });
  it("is false without an escalate action", () => {
    expect(emailEligible("escalation", { ...base, actions: [{ type: "push" }] })).toBe(false);
  });
});

describe("buildEmail", () => {
  it("says what the push says, with a link to the alert", () => {
    const m = buildEmail("primary", base, "h1", "e1", "a@x", 60);
    expect(m.to).toBe("a@x");
    expect(m.subject).toBe("Unattended fire — Kitchen");
    expect(m.text).toContain("Smoke near the stove");
    expect(m.text).toContain("https://hearthguard-2026.web.app/alerts/h1/e1");
    expect(m.html).toContain('href="https://hearthguard-2026.web.app/alerts/h1/e1"');
  });
  it("uses the backup wording for an escalation", () => {
    const m = buildEmail("escalation", base, "h1", "e1", "a@x", 60);
    expect(m.subject).toBe("Backup alert: Unattended fire — Kitchen");
    expect(m.text).toContain("No one has responded for 60 s.");
  });
  it("escapes HTML in event text", () => {
    const m = buildEmail("primary", { ...base, alertText: "<b>hot</b>" }, "h1", "e1", "a@x", 60);
    expect(m.html).toContain("&lt;b&gt;hot&lt;/b&gt;");
    expect(m.html).not.toContain("<b>hot</b>");
  });
});
