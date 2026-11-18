/**
 * Membership callables: invites, accept, roles and removal. These are the only way the
 * household `members` map changes; clients can never write it. Every check that decides a
 * write runs inside the transaction, on data read in that transaction. No email or other
 * PII is stored.
 */
import { randomBytes } from "node:crypto";
import {
  FieldPath,
  FieldValue,
  Timestamp,
  type DocumentData,
  type DocumentReference,
  type Firestore,
  type Transaction,
} from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";

export type MemberErrorCode =
  | "unauthenticated"
  | "anonymous"
  | "bad-request"
  | "not-primary"
  | "not-owner"
  | "not-member"
  | "too-many-invites"
  | "invite-missing"
  | "invite-expired"
  | "invite-used"
  | "invite-revoked"
  | "is-owner"
  | "already-member"
  | "in-another-household"
  | "owns-household"
  | "cannot-change-owner";

export class MemberError extends Error {
  readonly code: MemberErrorCode;
  constructor(code: MemberErrorCode, message: string = code) {
    super(message);
    this.name = "MemberError";
    this.code = code;
  }
}

export type Caller = { uid: string; anonymous: boolean };
export type Role = "primary" | "secondary";
export type InviteState = "open" | "expired" | "used" | "revoked" | "missing";
/** What preview tells the caller: the invite's state, or that they already belong here. */
export type PreviewState = InviteState | "owner" | "member";

export const INVITE_TTL_MS = 24 * 60 * 60 * 1000;
export const MAX_OPEN_INVITES = 5;
const DEFAULT_OWNER_NAME = "the household owner";

/** Maps a MemberError to the HttpsError a client sees; anything else passes through. */
export function toHttpsError(e: unknown): unknown {
  if (!(e instanceof MemberError)) return e;
  const status =
    e.code === "bad-request"
      ? "invalid-argument"
      : e.code === "unauthenticated"
        ? "unauthenticated"
        : "failed-precondition";
  return new HttpsError(status, e.message, { code: e.code });
}

// ---- argument checks (all run before any db access) ----

function requireCaller(caller: Caller | null): Caller {
  if (!caller) throw new MemberError("unauthenticated");
  if (caller.anonymous) throw new MemberError("anonymous");
  return caller;
}

function field(data: unknown, key: string): unknown {
  if (data === null || typeof data !== "object") return undefined;
  return (data as Record<string, unknown>)[key];
}

/** A Firestore-safe id of 1..128 chars: no slash, not `.`/`..`, not `__x__`. */
function id(data: unknown, key: string): string {
  const v = field(data, key);
  if (
    typeof v !== "string" ||
    v.length < 1 ||
    v.length > 128 ||
    v.includes("/") ||
    v === "." ||
    v === ".." ||
    /^__.*__$/.test(v)
  ) {
    throw new MemberError("bad-request", `bad ${key}`);
  }
  return v;
}

function role(data: unknown): Role {
  const v = field(data, "role");
  if (v !== "primary" && v !== "secondary") throw new MemberError("bad-request", "bad role");
  return v;
}

// ---- data helpers ----

type Household = { ownerUid?: string; members?: Record<string, string> };

/** Own-property check, so names like `constructor` never count as members. */
function isMember(h: Household, uid: string): boolean {
  return !!h.members && Object.hasOwn(h.members, uid);
}

function isPrimary(roleValue: string | undefined): boolean {
  return roleValue === "primary" || roleValue === "owner";
}

function millis(v: unknown): number {
  if (v instanceof Timestamp) return v.toMillis();
  if (typeof v === "number") return v;
  return 0; // unreadable expiry counts as expired
}

function inviteState(inv: DocumentData | undefined, now: number): InviteState {
  if (!inv) return "missing";
  if (inv.revoked === true) return "revoked";
  if (inv.usedBy != null) return "used";
  if (now > millis(inv.expiresAt)) return "expired";
  return "open";
}

const householdRef = (db: Firestore, hid: string) => db.collection("households").doc(hid);
const inviteRef = (db: Firestore, hid: string, inviteId: string) =>
  householdRef(db, hid).collection("invites").doc(inviteId);
const userRef = (db: Firestore, uid: string) => db.collection("users").doc(uid);
const memberField = (uid: string) => new FieldPath("members", uid);

async function readHousehold(tx: Transaction, ref: DocumentReference): Promise<Household | null> {
  const snap = await tx.get(ref);
  return snap.exists ? (snap.data() as Household) : null;
}

async function requirePrimary(tx: Transaction, db: Firestore, hid: string, uid: string) {
  const h = await readHousehold(tx, householdRef(db, hid));
  if (!h || !isMember(h, uid) || !isPrimary(h.members?.[uid])) {
    throw new MemberError("not-primary");
  }
  return h;
}

// ---- callables' core ----

export async function createInvite(
  db: Firestore,
  caller: Caller | null,
  data: unknown,
  now = Date.now(),
): Promise<{ inviteId: string; expiresAt: number }> {
  const { uid } = requireCaller(caller);
  const hid = id(data, "hid");
  const inviteId = randomBytes(16).toString("hex");
  const expiresAt = now + INVITE_TTL_MS;

  await db.runTransaction(async (tx) => {
    await requirePrimary(tx, db, hid, uid);
    // Unexpired invites are bounded by the 24 h window; filter used/revoked here.
    const live = await tx.get(
      householdRef(db, hid)
        .collection("invites")
        .where("expiresAt", ">=", Timestamp.fromMillis(now)),
    );
    const open = live.docs.filter((d) => inviteState(d.data(), now) === "open").length;
    if (open >= MAX_OPEN_INVITES) throw new MemberError("too-many-invites");
    tx.create(inviteRef(db, hid, inviteId), {
      role: "secondary",
      createdBy: uid,
      createdAt: Timestamp.fromMillis(now),
      expiresAt: Timestamp.fromMillis(expiresAt),
      usedBy: null,
      usedAt: null,
      revoked: false,
    });
  });
  return { inviteId, expiresAt };
}

export async function previewInvite(
  db: Firestore,
  caller: Caller | null,
  data: unknown,
  now = Date.now(),
): Promise<{ state: PreviewState; ownerName: string }> {
  const { uid } = requireCaller(caller);
  const hid = id(data, "hid");
  const inviteId = id(data, "inviteId");

  const [hSnap, invSnap] = await Promise.all([
    householdRef(db, hid).get(),
    inviteRef(db, hid, inviteId).get(),
  ]);
  if (!hSnap.exists) return { state: "missing", ownerName: DEFAULT_OWNER_NAME };
  // Same order as acceptInvite: a missing invite first, then the caller's own relationship
  // to the household, then the invite's state. So a member reopening their used link, or
  // the owner opening their own, is told so instead of "used"/"open".
  const h = hSnap.data() as Household;
  let state: PreviewState = inviteState(invSnap.data(), now);
  if (state !== "missing") {
    if (h.ownerUid === uid) state = "owner";
    else if (isMember(h, uid)) state = "member";
  }

  let ownerName = DEFAULT_OWNER_NAME;
  const ownerUid = hSnap.get("ownerUid");
  if (state !== "missing" && typeof ownerUid === "string" && ownerUid) {
    const name = (await householdRef(db, hid).collection("members").doc(ownerUid).get()).get(
      "displayName",
    );
    if (typeof name === "string" && name.trim()) ownerName = name;
  }
  return { state, ownerName };
}

export async function revokeInvite(
  db: Firestore,
  caller: Caller | null,
  data: unknown,
  _now = Date.now(),
): Promise<{ ok: true }> {
  const { uid } = requireCaller(caller);
  const hid = id(data, "hid");
  const inviteId = id(data, "inviteId");

  await db.runTransaction(async (tx) => {
    await requirePrimary(tx, db, hid, uid);
    const ref = inviteRef(db, hid, inviteId);
    if (!(await tx.get(ref)).exists) throw new MemberError("invite-missing");
    tx.update(ref, { revoked: true });
  });
  return { ok: true };
}

export async function acceptInvite(
  db: Firestore,
  caller: Caller | null,
  data: unknown,
  now = Date.now(),
): Promise<{ hid: string; role: "secondary" }> {
  const { uid } = requireCaller(caller);
  const hid = id(data, "hid");
  const inviteId = id(data, "inviteId");

  await db.runTransaction(async (tx) => {
    const hRef = householdRef(db, hid);
    const iRef = inviteRef(db, hid, inviteId);
    const uRef = userRef(db, uid);
    const ownRef = householdRef(db, uid);
    const [hSnap, iSnap, uSnap, ownSnap] = await tx.getAll(hRef, iRef, uRef, ownRef);

    const inv = iSnap.data();
    if (!inv || !hSnap.exists) throw new MemberError("invite-missing");
    const h = hSnap.data() as Household;
    if (h.ownerUid === uid) throw new MemberError("is-owner");
    if (isMember(h, uid)) throw new MemberError("already-member");

    const state = inviteState(inv, now);
    if (state === "revoked") throw new MemberError("invite-revoked");
    if (state === "used") throw new MemberError("invite-used");
    if (state === "expired") throw new MemberError("invite-expired");

    const joined = uSnap.get("householdId");
    if (uSnap.exists && joined != null && joined !== hid) {
      throw new MemberError("in-another-household");
    }
    const ownMembers = (ownSnap.get("members") ?? {}) as Record<string, string>;
    if (ownSnap.exists && Object.keys(ownMembers).some((m) => m !== uid)) {
      throw new MemberError("owns-household");
    }

    const at = Timestamp.fromMillis(now);
    tx.update(hRef, memberField(uid), "secondary");
    tx.update(iRef, { usedBy: uid, usedAt: at });
    tx.set(uRef, { householdId: hid, role: "secondary", joinedAt: at });
  });
  return { hid, role: "secondary" };
}

export async function setMemberRole(
  db: Firestore,
  caller: Caller | null,
  data: unknown,
  now = Date.now(),
): Promise<{ ok: true }> {
  const { uid: callerUid } = requireCaller(caller);
  const hid = id(data, "hid");
  const uid = id(data, "uid");
  const newRole = role(data);

  await db.runTransaction(async (tx) => {
    const hRef = householdRef(db, hid);
    const uRef = userRef(db, uid);
    const [hSnap, uSnap] = await tx.getAll(hRef, uRef);
    const h = hSnap.data() as Household | undefined;
    if (!h || h.ownerUid !== callerUid) throw new MemberError("not-owner");
    if (uid === h.ownerUid) throw new MemberError("cannot-change-owner");
    if (!isMember(h, uid)) throw new MemberError("not-member");

    tx.update(hRef, memberField(uid), newRole);
    const joined = uSnap.get("householdId");
    if (!uSnap.exists) {
      tx.set(uRef, { householdId: hid, role: newRole, joinedAt: Timestamp.fromMillis(now) });
    } else if (joined === hid) {
      tx.update(uRef, { role: newRole });
    }
    // A users doc naming another household is left alone: it is not ours to rewrite.
  });
  return { ok: true };
}

export async function removeMember(
  db: Firestore,
  caller: Caller | null,
  data: unknown,
  _now = Date.now(),
): Promise<{ ok: true }> {
  const { uid: callerUid } = requireCaller(caller);
  const hid = id(data, "hid");
  const uid = id(data, "uid");

  await db.runTransaction(async (tx) => {
    const hRef = householdRef(db, hid);
    const uRef = userRef(db, uid);
    const profileRef = hRef.collection("members").doc(uid);
    const [hSnap, uSnap] = await tx.getAll(hRef, uRef);
    const h = hSnap.data() as Household | undefined;
    if (!h) throw new MemberError("not-member");
    if (uid === h.ownerUid) throw new MemberError("cannot-change-owner");
    if (callerUid !== h.ownerUid && callerUid !== uid) throw new MemberError("not-owner");
    if (!isMember(h, uid)) throw new MemberError("not-member");

    const devices = await tx.get(profileRef.collection("devices"));

    tx.update(hRef, memberField(uid), FieldValue.delete());
    if (uSnap.exists && uSnap.get("householdId") === hid) tx.delete(uRef);
    tx.delete(profileRef);
    for (const d of devices.docs) tx.delete(d.ref);
  });
  return { ok: true };
}
