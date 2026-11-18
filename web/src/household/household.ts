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
  await setDoc(ref, { ...household, createdAt: serverTimestamp() });
  return household;
}
