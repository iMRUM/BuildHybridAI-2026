import { describe, expect, it } from "vitest";
import { classifyHouseholdError, HOUSEHOLD_ERROR_TEXT } from "./errors";

describe("classifyHouseholdError", () => {
  it.each([
    { code: "permission-denied" },
    { code: "unauthenticated" },
    { code: "appCheck/fetch-status-error" },
    { message: "Missing or invalid App Check token." },
  ])("treats %o as denied", (e) => {
    expect(classifyHouseholdError(e, true)).toBe("denied");
  });

  it.each([{ code: "unavailable" }, { code: "auth/network-request-failed" }])("treats %o as offline", (e) => {
    expect(classifyHouseholdError(e, true)).toBe("offline");
  });

  it("treats any error as offline when the browser is offline", () => {
    expect(classifyHouseholdError(new Error("x"), false)).toBe("offline");
  });

  it("prefers denied over offline", () => {
    expect(classifyHouseholdError({ code: "permission-denied" }, false)).toBe("denied");
  });

  it.each([new Error("boom"), "str", null])("treats %o as other", (e) => {
    expect(classifyHouseholdError(e, true)).toBe("other");
  });
});

describe("HOUSEHOLD_ERROR_TEXT", () => {
  it("has the plain-language copy", () => {
    expect(HOUSEHOLD_ERROR_TEXT).toEqual({
      denied: "This device couldn't be verified. Reload the page, or try another browser.",
      offline: "You're offline. Hearthguard will set up your household when you reconnect.",
      other: "Couldn't set up your household. Please try again.",
    });
  });
});
