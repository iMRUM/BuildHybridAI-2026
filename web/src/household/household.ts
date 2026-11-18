import { doc, getDoc, serverTimestamp, setDoc, type Firestore } from "firebase/firestore";

export type Household = {
  ownerUid: string;
  members: Record<string, "owner">;
  anonymous: boolean;
};

/** Reads households/{uid}, creating it (caller as the only member) when it is missing. */
export async function ensureHousehold(
  db: Firestore,
  user: { uid: string; isAnonymous: boolean },
): Promise<Household> {
  const ref = doc(db, `households/${user.uid}`);
  const snap = await getDoc(ref);
  if (snap.exists()) {
    const d = snap.data() as Household;
    return { ownerUid: d.ownerUid, members: d.members, anonymous: d.anonymous };
  }
  const household: Household = {
    ownerUid: user.uid,
    members: { [user.uid]: "owner" },
    anonymous: user.isAnonymous,
  };
  try {
    await setDoc(ref, { ...household, createdAt: serverTimestamp() });
  } catch (e) {
    // Another tab (or StrictMode's second effect) created it first; our write then
    // counts as an update, which the rules deny. Use the household that won.
    const again = await getDoc(ref);
    if (!again.exists()) throw e;
    const d = again.data() as Household;
    return { ownerUid: d.ownerUid, members: d.members, anonymous: d.anonymous };
  }
  return household;
}
