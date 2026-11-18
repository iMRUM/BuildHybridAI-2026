import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { initializeApp, getApps } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import {
  acceptInvite,
  createInvite,
  MemberError,
  previewInvite,
  removeMember,
  revokeInvite,
  setMemberRole,
  type Caller,
} from "../src/members.js";

const PROJECT = "hearthguard-2026";
const HOUR = 3_600_000;
let db: Firestore;

const as = (uid: string): Caller => ({ uid, anonymous: false });
const O = as("o");
const S = as("s");
const T = as("t");

async function clear() {
  const host = process.env.FIRESTORE_EMULATOR_HOST;
  if (!host) throw new Error("FIRESTORE_EMULATOR_HOST is not set; run through emulators:exec");
  const res = await fetch(
    `http://${host}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`,
    { method: "DELETE" },
  );
  if (!res.ok) throw new Error(`clear failed: ${res.status}`);
}

async function seed() {
  await db.doc("households/o").set({ ownerUid: "o", members: { o: "primary" } });
  await db.doc("households/o/members/o").set({ displayName: "Ada" });
}

async function codeOf(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    if (e instanceof MemberError) return e.code;
    throw e;
  }
  throw new Error("expected a MemberError");
}

async function members(): Promise<Record<string, string>> {
  return (await db.doc("households/o").get()).get("members");
}

/** Creates an invite as `o` and has `s` accept it. */
async function joinS() {
  const { inviteId } = await createInvite(db, O, { hid: "o" });
  await acceptInvite(db, S, { hid: "o", inviteId });
  return inviteId;
}

beforeAll(() => {
  if (!getApps().length) initializeApp({ projectId: PROJECT });
  db = getFirestore();
});

beforeEach(async () => {
  await clear();
  await seed();
});

describe("createInvite", () => {
  it("creates an invite with a 32 hex char id that expires in 24 h", async () => {
    const now = Date.now();
    const { inviteId, expiresAt } = await createInvite(db, O, { hid: "o" }, now);
    expect(inviteId).toMatch(/^[0-9a-f]{32}$/);
    expect(expiresAt).toBe(now + 24 * HOUR);
    const inv = await db.doc(`households/o/invites/${inviteId}`).get();
    expect(inv.exists).toBe(true);
    expect(inv.get("role")).toBe("secondary");
    expect(inv.get("createdBy")).toBe("o");
    expect(inv.get("usedBy")).toBeNull();
    expect(inv.get("usedAt")).toBeNull();
    expect(inv.get("revoked")).toBe(false);
    expect(inv.get("expiresAt").toMillis()).toBe(now + 24 * HOUR);
  });

  it("accepts the legacy owner role as primary", async () => {
    await db.doc("households/o").set({ ownerUid: "o", members: { o: "owner" } });
    await expect(createInvite(db, O, { hid: "o" })).resolves.toHaveProperty("inviteId");
  });

  it("refuses a non-member with not-primary", async () => {
    expect(await codeOf(createInvite(db, T, { hid: "o" }))).toBe("not-primary");
  });

  it("refuses a secondary with not-primary", async () => {
    await joinS();
    expect(await codeOf(createInvite(db, S, { hid: "o" }))).toBe("not-primary");
  });

  it("refuses a sixth open invite with too-many-invites", async () => {
    for (let i = 0; i < 5; i++) await createInvite(db, O, { hid: "o" });
    expect(await codeOf(createInvite(db, O, { hid: "o" }))).toBe("too-many-invites");
  });

  it("does not count used, revoked or expired invites", async () => {
    const now = Date.now();
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) ids.push((await createInvite(db, O, { hid: "o" }, now)).inviteId);
    await revokeInvite(db, O, { hid: "o", inviteId: ids[0] });
    await expect(createInvite(db, O, { hid: "o" }, now)).resolves.toHaveProperty("inviteId");
    // A day later all of them have expired.
    await expect(createInvite(db, O, { hid: "o" }, now + 25 * HOUR)).resolves.toHaveProperty(
      "inviteId",
    );
  });
});

describe("previewInvite", () => {
  it("shows an open invite with the owner's name", async () => {
    const { inviteId } = await createInvite(db, O, { hid: "o" });
    expect(await previewInvite(db, T, { hid: "o", inviteId })).toEqual({
      state: "open",
      ownerName: "Ada",
    });
  });

  it("shows an expired invite", async () => {
    const now = Date.now();
    const { inviteId } = await createInvite(db, O, { hid: "o" }, now);
    const p = await previewInvite(db, T, { hid: "o", inviteId }, now + 25 * HOUR);
    expect(p.state).toBe("expired");
  });

  it("shows a missing invite", async () => {
    const p = await previewInvite(db, T, { hid: "o", inviteId: "nope" });
    expect(p.state).toBe("missing");
  });

  it("shows used and revoked invites", async () => {
    const used = await joinS();
    expect((await previewInvite(db, T, { hid: "o", inviteId: used })).state).toBe("used");
    const { inviteId } = await createInvite(db, O, { hid: "o" });
    await revokeInvite(db, O, { hid: "o", inviteId });
    expect((await previewInvite(db, T, { hid: "o", inviteId })).state).toBe("revoked");
  });

  it("tells the owner the link is for their own household", async () => {
    const { inviteId } = await createInvite(db, O, { hid: "o" });
    expect(await previewInvite(db, O, { hid: "o", inviteId })).toEqual({
      state: "owner",
      ownerName: "Ada",
    });
  });

  it("tells a member reopening their used invite that they are a member", async () => {
    const used = await joinS();
    expect(await previewInvite(db, S, { hid: "o", inviteId: used })).toEqual({
      state: "member",
      ownerName: "Ada",
    });
  });

  it("does not treat an inherited property name as membership", async () => {
    const { inviteId } = await createInvite(db, O, { hid: "o" });
    const p = await previewInvite(db, as("constructor"), { hid: "o", inviteId });
    expect(p.state).toBe("open");
  });

  it("falls back to a generic owner name without a profile", async () => {
    await db.doc("households/o/members/o").delete();
    const { inviteId } = await createInvite(db, O, { hid: "o" });
    expect((await previewInvite(db, T, { hid: "o", inviteId })).ownerName).toBe(
      "the household owner",
    );
  });
});

describe("revokeInvite", () => {
  it("lets a primary revoke and refuses others", async () => {
    const { inviteId } = await createInvite(db, O, { hid: "o" });
    expect(await codeOf(revokeInvite(db, T, { hid: "o", inviteId }))).toBe("not-primary");
    await expect(revokeInvite(db, O, { hid: "o", inviteId })).resolves.toEqual({ ok: true });
    expect((await db.doc(`households/o/invites/${inviteId}`).get()).get("revoked")).toBe(true);
    expect(await codeOf(acceptInvite(db, T, { hid: "o", inviteId }))).toBe("invite-revoked");
  });

  it("refuses a missing invite", async () => {
    expect(await codeOf(revokeInvite(db, O, { hid: "o", inviteId: "nope" }))).toBe(
      "invite-missing",
    );
  });
});

describe("acceptInvite", () => {
  it("adds the caller as a secondary", async () => {
    const { inviteId } = await createInvite(db, O, { hid: "o" });
    expect(await acceptInvite(db, S, { hid: "o", inviteId })).toEqual({
      hid: "o",
      role: "secondary",
    });
    expect((await members()).s).toBe("secondary");
    const u = await db.doc("users/s").get();
    expect(u.get("householdId")).toBe("o");
    expect(u.get("role")).toBe("secondary");
    expect(u.get("joinedAt")).toBeDefined();
    const inv = await db.doc(`households/o/invites/${inviteId}`).get();
    expect(inv.get("usedBy")).toBe("s");
    expect(inv.get("usedAt")).not.toBeNull();
  });

  it("refuses a second accept by the same member with already-member", async () => {
    const inviteId = await joinS();
    expect(await codeOf(acceptInvite(db, S, { hid: "o", inviteId }))).toBe("already-member");
  });

  it("refuses a used invite with invite-used", async () => {
    const inviteId = await joinS();
    expect(await codeOf(acceptInvite(db, T, { hid: "o", inviteId }))).toBe("invite-used");
  });

  it("refuses the owner with is-owner", async () => {
    const { inviteId } = await createInvite(db, O, { hid: "o" });
    expect(await codeOf(acceptInvite(db, O, { hid: "o", inviteId }))).toBe("is-owner");
  });

  it("refuses a missing invite with invite-missing", async () => {
    expect(await codeOf(acceptInvite(db, T, { hid: "o", inviteId: "nope" }))).toBe(
      "invite-missing",
    );
  });

  it("refuses an expired invite with invite-expired", async () => {
    const now = Date.now();
    const { inviteId } = await createInvite(db, O, { hid: "o" }, now);
    expect(await codeOf(acceptInvite(db, T, { hid: "o", inviteId }, now + 25 * HOUR))).toBe(
      "invite-expired",
    );
  });

  it("lets exactly one of two parallel accepts win", async () => {
    const { inviteId } = await createInvite(db, O, { hid: "o" });
    const results = await Promise.allSettled([
      acceptInvite(db, S, { hid: "o", inviteId }),
      acceptInvite(db, T, { hid: "o", inviteId }),
    ]);
    const won = results.filter((r) => r.status === "fulfilled");
    const lost = results.filter((r) => r.status === "rejected");
    expect(won).toHaveLength(1);
    expect(lost).toHaveLength(1);
    expect((lost[0] as PromiseRejectedResult).reason).toBeInstanceOf(MemberError);
    expect((lost[0] as PromiseRejectedResult).reason.code).toBe("invite-used");
    const m = await members();
    expect(Object.keys(m).sort().filter((k) => k !== "o")).toHaveLength(1);
  });

  it("refuses a caller who runs a household with other members", async () => {
    await db.doc("households/t").set({ ownerUid: "t", members: { t: "primary", x: "secondary" } });
    const { inviteId } = await createInvite(db, O, { hid: "o" });
    expect(await codeOf(acceptInvite(db, T, { hid: "o", inviteId }))).toBe("owns-household");
    expect((await members()).t).toBeUndefined();
  });

  it("lets a caller whose own household is solo join", async () => {
    await db.doc("households/t").set({ ownerUid: "t", members: { t: "primary" } });
    const { inviteId } = await createInvite(db, O, { hid: "o" });
    await expect(acceptInvite(db, T, { hid: "o", inviteId })).resolves.toEqual({
      hid: "o",
      role: "secondary",
    });
    expect((await members()).t).toBe("secondary");
    expect((await db.doc("households/t").get()).exists).toBe(true);
  });

  it("refuses a caller already in another household", async () => {
    await db.doc("users/t").set({ householdId: "other", role: "secondary" });
    const { inviteId } = await createInvite(db, O, { hid: "o" });
    expect(await codeOf(acceptInvite(db, T, { hid: "o", inviteId }))).toBe(
      "in-another-household",
    );
  });
});

describe("setMemberRole", () => {
  it("lets the owner promote a secondary", async () => {
    await joinS();
    await expect(
      setMemberRole(db, O, { hid: "o", uid: "s", role: "primary" }),
    ).resolves.toEqual({ ok: true });
    expect((await members()).s).toBe("primary");
    expect((await db.doc("users/s").get()).get("role")).toBe("primary");
  });

  it("refuses a non-owner with not-owner", async () => {
    await joinS();
    expect(await codeOf(setMemberRole(db, S, { hid: "o", uid: "s", role: "primary" }))).toBe(
      "not-owner",
    );
  });

  it("refuses to change the owner with cannot-change-owner", async () => {
    expect(
      await codeOf(setMemberRole(db, O, { hid: "o", uid: "o", role: "secondary" })),
    ).toBe("cannot-change-owner");
  });

  it("refuses a non-member target with not-member", async () => {
    expect(await codeOf(setMemberRole(db, O, { hid: "o", uid: "t", role: "primary" }))).toBe(
      "not-member",
    );
  });

  it("refuses an inherited property name as a target with not-member", async () => {
    expect(
      await codeOf(setMemberRole(db, O, { hid: "o", uid: "constructor", role: "primary" })),
    ).toBe("not-member");
    expect(Object.hasOwn(await members(), "constructor")).toBe(false);
  });
});

describe("removeMember", () => {
  async function joinWithDevices() {
    await joinS();
    await db.doc("households/o/members/s").set({ displayName: "Sam" });
    await db.doc("households/o/members/s/devices/d1").set({ token: "t1" });
    await db.doc("households/o/members/s/devices/d2").set({ token: "t2" });
  }

  async function expectGone() {
    expect((await members()).s).toBeUndefined();
    expect((await db.doc("users/s").get()).exists).toBe(false);
    expect((await db.doc("households/o/members/s").get()).exists).toBe(false);
    expect((await db.collection("households/o/members/s/devices").get()).size).toBe(0);
  }

  it("lets the owner remove a member and their devices", async () => {
    await joinWithDevices();
    await expect(removeMember(db, O, { hid: "o", uid: "s" })).resolves.toEqual({ ok: true });
    await expectGone();
    expect((await members()).o).toBe("primary");
  });

  it("lets a member remove themself", async () => {
    await joinWithDevices();
    await expect(removeMember(db, S, { hid: "o", uid: "s" })).resolves.toEqual({ ok: true });
    await expectGone();
  });

  it("refuses removing the owner with cannot-change-owner", async () => {
    await joinS();
    expect(await codeOf(removeMember(db, S, { hid: "o", uid: "o" }))).toBe("cannot-change-owner");
    expect(await codeOf(removeMember(db, O, { hid: "o", uid: "o" }))).toBe("cannot-change-owner");
  });

  it("refuses a member removing someone else with not-owner", async () => {
    await joinS();
    const { inviteId } = await createInvite(db, O, { hid: "o" });
    await acceptInvite(db, T, { hid: "o", inviteId });
    expect(await codeOf(removeMember(db, S, { hid: "o", uid: "t" }))).toBe("not-owner");
    expect((await members()).t).toBe("secondary");
  });

  it("refuses a non-member target with not-member", async () => {
    expect(await codeOf(removeMember(db, O, { hid: "o", uid: "t" }))).toBe("not-member");
    expect(await codeOf(removeMember(db, O, { hid: "o", uid: "constructor" }))).toBe(
      "not-member",
    );
  });

  it("leaves a users doc that points at another household", async () => {
    await joinS();
    await db.doc("users/s").set({ householdId: "other", role: "secondary" });
    await removeMember(db, O, { hid: "o", uid: "s" });
    expect((await db.doc("users/s").get()).get("householdId")).toBe("other");
  });
});
