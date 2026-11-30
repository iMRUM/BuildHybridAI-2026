import { doc, getDoc, serverTimestamp, setDoc, updateDoc, type Firestore, onSnapshot } from "firebase/firestore";
import { DEFAULT_SETTINGS, type HouseholdSettings, type Role } from "../rules/model";

export type Household = {
  /** The household's document id (the owner's uid). */
  id: string;
  /** The signed-in user's role in this household. */
  myRole: Role;
  ownerUid: string;
  members: Record<string, Role>;
  anonymous: boolean;
  settings: HouseholdSettings;
};

/** P03 households store the owner as "owner"; that role is read as "primary". */
export function normaliseRole(v: unknown): Role | null {
  if (v === "owner" || v === "primary") return "primary";
  if (v === "secondary") return "secondary";
  return null;
}

function fromData(id: string, myRole: Role, d: Record<string, unknown>): Household {
  const members: Record<string, Role> = {};
  for (const [uid, raw] of Object.entries((d.members as Record<string, unknown>) ?? {})) {
    const role = normaliseRole(raw);
    if (role) members[uid] = role;
  }
  return {
    id,
    myRole,
    ownerUid: d.ownerUid as string,
    members,
    anonymous: d.anonymous as boolean,
    settings: { ...DEFAULT_SETTINGS, ...((d.settings as Partial<HouseholdSettings>) ?? {}) },
  };
}

/** Reads households/{uid}, creating it (caller as the only, primary member) when it is missing. */
export async function ensureHousehold(
  db: Firestore,
  user: { uid: string; isAnonymous: boolean },
): Promise<Household> {
  const ref = doc(db, `households/${user.uid}`);
  const snap = await getDoc(ref);
  if (snap.exists()) return fromData(user.uid, "primary", snap.data());
  const created = { ownerUid: user.uid, members: { [user.uid]: "primary" as Role }, anonymous: user.isAnonymous };
  try {
    await setDoc(ref, { ...created, createdAt: serverTimestamp() });
  } catch (e) {
    // Another tab (or StrictMode's second effect) created it first; our write then
    // counts as an update, which the rules deny. Use the household that won.
    const again = await getDoc(ref);
    if (!again.exists()) throw e;
    return fromData(user.uid, "primary", again.data());
  }
  return { id: user.uid, myRole: "primary", ...created, settings: { ...DEFAULT_SETTINGS } };
}

/**
 * Follows households/{hid} live (P43): members, roles and settings change while a screen is open.
 * Calls back with null when the doc is gone or `uid` is no longer a member; `gone` marks a delete the server confirmed.
 */
export function watchHousehold(
  db: Firestore,
  hid: string,
  uid: string,
  onChange: (h: Household | null, gone?: true) => void,
): () => void {
  return onSnapshot(
    doc(db, `households/${hid}`),
    (snap) => {
      // P82: `gone` only when the server confirms the doc was deleted (the guest sweep), never from the cache.
      if (!snap.exists()) return snap.metadata.fromCache ? onChange(null) : onChange(null, true);
      const h = fromData(hid, "primary", snap.data());
      const role = Object.hasOwn(h.members, uid) ? h.members[uid] : undefined;
      onChange(role ? { ...h, myRole: role } : null);
    },
    // Removed from the household: the rules end the listener with permission-denied, which means
    // "no longer a member" (P43 final review). Other errors (offline) keep what is on screen.
    (e) => {
      if ((e as { code?: unknown } | null)?.code === "permission-denied") onChange(null);
      else console.warn("watchHousehold failed", e);
    },
  );
}

/** Primaries only (rules). Writes just the given settings. */
export async function updateSettings(db: Firestore, hid: string, patch: Partial<HouseholdSettings>): Promise<void> {
  const fields: Record<string, number> = {};
  for (const [k, v] of Object.entries(patch)) if (v !== undefined) fields[`settings.${k}`] = v;
  await updateDoc(doc(db, `households/${hid}`), fields);
}

/**
 * A member's own display profile, readable by the household. No email (PII) and no
 * role: the role lives only in the household's members map.
 */
export async function saveMemberProfile(
  db: Firestore,
  hid: string,
  uid: string,
  profile: { displayName: string },
): Promise<void> {
  await setDoc(doc(db, `households/${hid}/members/${uid}`), { ...profile, updatedAt: serverTimestamp() });
}

/** P111: the member's own email opt-in. Updates only the flag, so the name stays. */
export async function setEmailAlerts(db: Firestore, hid: string, uid: string, on: boolean): Promise<void> {
  await updateDoc(doc(db, `households/${hid}/members/${uid}`), { emailAlerts: on, updatedAt: serverTimestamp() });
}

/**
 * The household this user works in: the one named by users/{uid} when they are still a
 * member of it, otherwise their own. A missing users doc, a permission-denied read or a
 * removed membership all mean "not joined"; other errors (offline) propagate.
 */
export async function resolveHousehold(
  db: Firestore,
  user: { uid: string; isAnonymous: boolean },
): Promise<Household> {
  const denied = (e: unknown) => (e as { code?: unknown } | null)?.code === "permission-denied";
  let hid: unknown;
  try {
    const link = await getDoc(doc(db, `users/${user.uid}`));
    hid = link.exists() ? (link.data().householdId as unknown) : undefined;
  } catch (e) {
    if (!denied(e)) throw e; // a denied users read counts as a missing doc
  }
  if (typeof hid === "string" && hid && hid !== user.uid) {
    try {
      const snap = await getDoc(doc(db, `households/${hid}`));
      if (snap.exists()) {
        const h = fromData(hid, "primary", snap.data());
        const role = Object.hasOwn(h.members, user.uid) ? h.members[user.uid] : undefined;
        if (role) return { ...h, myRole: role };
      }
    } catch (e) {
      if (!denied(e)) throw e;
    }
  }
  return ensureHousehold(db, user);
}

/** Writes the caller's display profile, only when they do not have one yet. */
export async function ensureProfile(
  db: Firestore,
  hid: string,
  user: { uid: string; displayName: string | null; isAnonymous: boolean },
): Promise<void> {
  const ref = doc(db, `households/${hid}/members/${user.uid}`);
  if ((await getDoc(ref)).exists()) return;
  const name = user.displayName?.trim().slice(0, 60);
  await saveMemberProfile(db, hid, user.uid, { displayName: name || (user.isAnonymous ? "Guest" : "Member") });
}
