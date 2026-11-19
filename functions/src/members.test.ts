import { describe, expect, it } from "vitest";
import type { Firestore } from "firebase-admin/firestore";
import {
  acceptInvite,
  createInvite,
  MemberError,
  previewInvite,
  removeMember,
  revokeInvite,
  setMemberRole,
  toHttpsError,
  type Caller,
} from "./members.js";

/** A db that fails the test on any use: validation must throw before touching it. */
const noDb = new Proxy({} as Firestore, {
  get() {
    throw new Error("db used before validation");
  },
});

const user: Caller = { uid: "u1", anonymous: false };
const guest: Caller = { uid: "g1", anonymous: true };

const fns = {
  createInvite: (c: Caller | null, d: unknown) => createInvite(noDb, c, d),
  previewInvite: (c: Caller | null, d: unknown) => previewInvite(noDb, c, d),
  revokeInvite: (c: Caller | null, d: unknown) => revokeInvite(noDb, c, d),
  acceptInvite: (c: Caller | null, d: unknown) => acceptInvite(noDb, c, d),
  setMemberRole: (c: Caller | null, d: unknown) => setMemberRole(noDb, c, d),
  removeMember: (c: Caller | null, d: unknown) => removeMember(noDb, c, d),
};

async function codeOf(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    if (e instanceof MemberError) return e.code;
    throw e;
  }
  throw new Error("expected a MemberError");
}

describe.each(Object.entries(fns))("%s argument checks", (_name, fn) => {
  it("rejects a null caller with unauthenticated", async () => {
    expect(await codeOf(fn(null, { hid: "o" }))).toBe("unauthenticated");
  });
  it("rejects an anonymous caller with anonymous", async () => {
    expect(await codeOf(fn(guest, { hid: "o" }))).toBe("anonymous");
  });
  it("rejects a non-string hid with bad-request", async () => {
    expect(await codeOf(fn(user, { hid: 5 }))).toBe("bad-request");
  });
  it("rejects missing data with bad-request", async () => {
    expect(await codeOf(fn(user, null))).toBe("bad-request");
  });
  it("rejects an empty or too long hid", async () => {
    expect(await codeOf(fn(user, { hid: "" }))).toBe("bad-request");
    expect(await codeOf(fn(user, { hid: "a".repeat(129) }))).toBe("bad-request");
  });
  it("rejects an id with a slash, so it cannot address another path", async () => {
    expect(await codeOf(fn(user, { hid: "o/invites/x" }))).toBe("bad-request");
  });
});

describe("per-function arguments", () => {
  it("invite functions need an inviteId", async () => {
    for (const fn of [fns.previewInvite, fns.revokeInvite, fns.acceptInvite]) {
      expect(await codeOf(fn(user, { hid: "o" }))).toBe("bad-request");
      expect(await codeOf(fn(user, { hid: "o", inviteId: 7 }))).toBe("bad-request");
    }
  });
  it("member functions need a uid", async () => {
    for (const fn of [fns.setMemberRole, fns.removeMember]) {
      expect(await codeOf(fn(user, { hid: "o", role: "primary" }))).toBe("bad-request");
    }
  });
  it("setMemberRole needs primary or secondary", async () => {
    expect(await codeOf(fns.setMemberRole(user, { hid: "o", uid: "s", role: "owner" }))).toBe(
      "bad-request",
    );
  });
});

describe("toHttpsError", () => {
  it("maps bad-request to invalid-argument", () => {
    const e = toHttpsError(new MemberError("bad-request"));
    expect(e.code).toBe("invalid-argument");
    expect(e.details).toEqual({ code: "bad-request" });
  });
  it("maps unauthenticated to unauthenticated", () => {
    expect(toHttpsError(new MemberError("unauthenticated")).code).toBe("unauthenticated");
  });
  it("maps other codes to failed-precondition with details.code", () => {
    const e = toHttpsError(new MemberError("invite-used"));
    expect(e.code).toBe("failed-precondition");
    expect(e.details).toEqual({ code: "invite-used" });
  });
  it("passes other errors through unchanged", () => {
    const err = new Error("boom");
    expect(toHttpsError(err)).toBe(err);
  });
});
