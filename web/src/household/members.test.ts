import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../firebase/app", () => ({ functions: {}, db: {} }));

import { inviteLink, MEMBER_ERROR_TEXT, memberErrorCode } from "./members";

describe("memberErrorCode", () => {
  it("reads details.code", () => {
    expect(memberErrorCode({ code: "functions/failed-precondition", details: { code: "invite-used" } })).toBe("invite-used");
  });
  it("maps unavailable to offline", () => {
    expect(memberErrorCode({ code: "functions/unavailable" })).toBe("offline");
  });
  describe("with navigator.onLine", () => {
    afterEach(() => vi.unstubAllGlobals());
    const stub = (onLine: boolean) => vi.stubGlobal("navigator", { onLine });
    it("treats a failed fetch while offline as offline", () => {
      stub(false);
      expect(memberErrorCode({ code: "functions/internal" })).toBe("offline");
    });
    it("treats the same error while online as other", () => {
      stub(true);
      expect(memberErrorCode({ code: "functions/internal" })).toBe("other");
    });
    it("lets a known details.code win while offline", () => {
      stub(false);
      expect(memberErrorCode({ code: "functions/failed-precondition", details: { code: "invite-used" } })).toBe("invite-used");
    });
  });
  it("falls back to other", () => {
    expect(memberErrorCode(new Error("x"))).toBe("other");
    expect(memberErrorCode({ details: { code: "nonsense" } })).toBe("other");
    expect(memberErrorCode(null)).toBe("other");
  });
  it("has text for every code", () => {
    expect(MEMBER_ERROR_TEXT["invite-expired"]).toBe("This invite has expired. Ask for a new link.");
    // The server throws is-owner only from accept: the owner opened their own link.
    expect(MEMBER_ERROR_TEXT["is-owner"]).toBe("This is your own invite.");
    for (const [k, v] of Object.entries(MEMBER_ERROR_TEXT)) {
      expect(v, k).toMatch(/^[A-Z].*[.!?]$/);
      expect(v, k).not.toMatch(/household/i); // P114: people see "People", never "household"
    }
  });
});

describe("inviteLink", () => {
  it("builds the join url", () => {
    expect(inviteLink("https://x", "o", "abc")).toBe("https://x/join/o/abc");
  });
});
