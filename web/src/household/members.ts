import { httpsCallable } from "firebase/functions";
import { collection, onSnapshot, type Firestore, type Timestamp, type Unsubscribe } from "firebase/firestore";
import { functions } from "../firebase/app";
import type { Role } from "../rules/model";

/** Mirrors the functions package's MemberErrorCode (not imported across packages). */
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

export type InviteState = "open" | "expired" | "used" | "revoked" | "missing";
/** Preview's answer: the invite's state, or that the caller already owns or belongs to it. */
export type PreviewState = InviteState | "owner" | "member";

export type InviteResult = { inviteId: string; expiresAt: number };
export type InvitePreview = { state: PreviewState; ownerName: string };
export type AcceptResult = { hid: string; role: "secondary" };

const call = <I, O>(name: string) => {
  const fn = httpsCallable<I, O>(functions, name);
  return async (data: I): Promise<O> => (await fn(data)).data;
};

export const createInvite = (hid: string) => call<{ hid: string }, InviteResult>("createInvite")({ hid });
export const previewInvite = (hid: string, inviteId: string) =>
  call<{ hid: string; inviteId: string }, InvitePreview>("previewInvite")({ hid, inviteId });
export const acceptInvite = (hid: string, inviteId: string) =>
  call<{ hid: string; inviteId: string }, AcceptResult>("acceptInvite")({ hid, inviteId });
export const revokeInvite = (hid: string, inviteId: string) =>
  call<{ hid: string; inviteId: string }, { ok: true }>("revokeInvite")({ hid, inviteId });
export const setMemberRole = (hid: string, uid: string, role: Role) =>
  call<{ hid: string; uid: string; role: Role }, { ok: true }>("setMemberRole")({ hid, uid, role });
export const removeMember = (hid: string, uid: string) =>
  call<{ hid: string; uid: string }, { ok: true }>("removeMember")({ hid, uid });

export type MemberErrorKey = MemberErrorCode | "offline" | "other";

export const MEMBER_ERROR_TEXT: Record<MemberErrorKey, string> = {
  unauthenticated: "Sign in to continue.",
  anonymous: "Guests cannot do this. Sign in with an account first.",
  "bad-request": "Something was wrong with that request. Please try again.",
  "not-primary": "Only a primary can do this.",
  "not-owner": "Only the owner can do this.",
  "not-member": "That person isn't on your People list.",
  "too-many-invites": "Too many open invites. Revoke one or wait for it to expire.",
  "invite-missing": "This invite link is not valid.",
  "invite-expired": "This invite has expired. Ask for a new link.",
  "invite-used": "This invite has already been used. Ask for a new link.",
  "invite-revoked": "This invite was cancelled. Ask for a new link.",
  "is-owner": "This is your own invite.",
  "already-member": "You're already on this People list.",
  "in-another-household": "You're already on someone else's People list. Leave it before joining this one.",
  "owns-household": "Your own People list has other people on it. Remove them before joining someone else's.",
  "cannot-change-owner": "The owner's role cannot be changed.",
  offline: "You appear to be offline. Check your connection and try again.",
  other: "Something went wrong. Please try again.",
};

/** Reads the typed code the callables put in `details.code`; unknown shapes are "other". */
export function memberErrorCode(e: unknown): MemberErrorKey {
  const err = e as { code?: unknown; details?: { code?: unknown } } | null;
  if (err?.code === "functions/unavailable") return "offline";
  const c = err?.details?.code;
  if (typeof c === "string" && Object.prototype.hasOwnProperty.call(MEMBER_ERROR_TEXT, c) && c !== "offline" && c !== "other") {
    return c as MemberErrorCode;
  }
  // The SDK reports a failed fetch (status 0) as functions/internal, so use the browser's own signal.
  if (c === undefined && globalThis.navigator?.onLine === false) return "offline";
  return "other";
}

export const inviteLink = (origin: string, hid: string, inviteId: string) => `${origin}/join/${hid}/${inviteId}`;

export type InviteDoc = {
  id: string;
  role: Role;
  createdBy: string;
  createdAt: Timestamp | null;
  expiresAt: Timestamp | null;
  usedBy: string | null;
  usedAt: Timestamp | null;
  revoked: boolean;
};

/** `emailAlerts`: the member opted in to alert emails (P111); off unless stored as true. */
export type ProfileDoc = { uid: string; displayName: string; emailAlerts: boolean };

/** Live list of a household's invites (primaries only, per the rules). */
export function watchInvites(
  db: Firestore,
  hid: string,
  cb: (invites: InviteDoc[]) => void,
  onError?: (e: Error) => void,
): Unsubscribe {
  return onSnapshot(
    collection(db, `households/${hid}/invites`),
    (snap) =>
      cb(
        snap.docs.map((d) => {
          const x = d.data();
          return {
            id: d.id,
            role: (x.role as Role) ?? "secondary",
            createdBy: x.createdBy as string,
            createdAt: (x.createdAt as Timestamp) ?? null,
            expiresAt: (x.expiresAt as Timestamp) ?? null,
            usedBy: (x.usedBy as string | null) ?? null,
            usedAt: (x.usedAt as Timestamp | null) ?? null,
            revoked: x.revoked === true,
          };
        }),
      ),
    (e) => onError?.(e),
  );
}

/** Live list of member display profiles. */
export function watchProfiles(
  db: Firestore,
  hid: string,
  cb: (profiles: ProfileDoc[]) => void,
  onError?: (e: Error) => void,
): Unsubscribe {
  return onSnapshot(
    collection(db, `households/${hid}/members`),
    (snap) =>
      cb(
        snap.docs.map((d) => ({
          uid: d.id,
          displayName: (d.data().displayName as string) ?? "",
          emailAlerts: d.data().emailAlerts === true,
        })),
      ),
    (e) => onError?.(e),
  );
}
