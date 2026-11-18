import { describe, expect, it, vi } from "vitest";

vi.mock("../firebase/app", () => ({ functions: {}, db: {} }));

import { inviteLink, MEMBER_ERROR_TEXT, memberErrorCode } from "./members";

describe("memberErrorCode", () => {
  it("reads details.code", () => {
    expect(memberErrorCode({ code: "functions/failed-precondition", details: { code: "invite-used" } })).toBe("invite-used");
  });
  it("maps unavailable to offline", () => {
    expect(memberErrorCode({ code: "functions/unavailable" })).toBe("offline");
  });
  it("falls back to other", () => {
    expect(memberErrorCode(new Error("x"))).toBe("other");
    expect(memberErrorCode({ details: { code: "nonsense" } })).toBe("other");
    expect(memberErrorCode(null)).toBe("other");
  });
  it("has text for every code", () => {
    expect(MEMBER_ERROR_TEXT["invite-expired"]).toBe("This invite has expired. Ask for a new link.");
    expect(MEMBER_ERROR_TEXT.offline).toBeTruthy();
    expect(MEMBER_ERROR_TEXT.other).toBeTruthy();
  });
});

describe("inviteLink", () => {
  it("builds the join url", () => {
    expect(inviteLink("https://x", "o", "abc")).toBe("https://x/join/o/abc");
  });
});
