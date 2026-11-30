import { afterEach, describe, expect, it, vi } from "vitest";
import { testEmailOutcome, testEmailRetryAfter } from "./testEmail";

const err = (code: string, message: string) => Object.assign(new Error(message), { code });

afterEach(() => vi.unstubAllGlobals());

describe("testEmailOutcome", () => {
  it.each([
    ["functions/resource-exhausted", "too-soon", "too-soon"],
    ["functions/resource-exhausted", "daily-limit", "daily-limit"],
    ["functions/failed-precondition", "no-verified-email", "no-verified-email"],
    ["functions/unavailable", "email-off", "email-off"],
    ["functions/unavailable", "unavailable", "offline"],
    ["functions/deadline-exceeded", "deadline-exceeded", "offline"],
    ["functions/internal", "send-failed", "failed"],
    ["functions/permission-denied", "not-member", "failed"],
  ])("maps %s %s to %s", (code, message, outcome) => {
    expect(testEmailOutcome(err(code, message))).toBe(outcome);
  });

  it.each([
    ["functions/resource-exhausted", "daily-limit [429]", "daily-limit"],
    ["functions/resource-exhausted", "too-soon [429]", "too-soon"],
    ["functions/failed-precondition", "no-verified-email [400]", "no-verified-email"],
    ["functions/unavailable", "email-off [503]", "email-off"],
  ])("reads the reason the SDK suffixes with the HTTP status: %s %s", (code, message, outcome) => {
    expect(testEmailOutcome(err(code, message))).toBe(outcome);
  });

  it("says offline when the browser is offline, whatever the error", () => {
    vi.stubGlobal("navigator", { onLine: false });
    expect(testEmailOutcome(err("functions/internal", "internal"))).toBe("offline");
  });

  it("treats a non-Firebase error as failed", () => {
    expect(testEmailOutcome("boom")).toBe("failed");
  });
});

describe("testEmailRetryAfter", () => {
  it("reads the server's wait", () => {
    expect(testEmailRetryAfter(Object.assign(new Error("too-soon [429]"), { details: { retryAfterSec: 42 } }))).toBe(42);
  });
  it("falls back to a minute", () => {
    expect(testEmailRetryAfter(new Error("too-soon"))).toBe(60);
  });
});
