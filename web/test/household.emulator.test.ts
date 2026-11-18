// @vitest-environment node
// Real SDK + Auth and Firestore emulators + the real rules: the shell's sign-in → household path.
import { afterAll, describe, expect, it } from "vitest";
import { deleteApp, initializeApp } from "firebase/app";
import { connectAuthEmulator, getAuth, signInAnonymously, signOut } from "firebase/auth";
import { connectFirestoreEmulator, doc, getDoc, getFirestore, terminate } from "firebase/firestore";
import { ensureHousehold } from "../src/household/household";

const app = initializeApp({ apiKey: "demo-key", projectId: "hearthguard-2026" }, "emulator-test");
const auth = getAuth(app);
const db = getFirestore(app);
connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
connectFirestoreEmulator(db, "127.0.0.1", 8080);

afterAll(async () => {
  await signOut(auth);
  await terminate(db);
  await deleteApp(app);
});

describe("guest sign-in → household (emulators)", () => {
  it("creates the guest's household once and reads it back", async () => {
    const { user } = await signInAnonymously(auth);
    const first = await ensureHousehold(db, user);
    expect(first).toEqual({ ownerUid: user.uid, members: { [user.uid]: "owner" }, anonymous: true });
    const again = await ensureHousehold(db, user);
    expect(again).toEqual(first);
    const snap = await getDoc(doc(db, `households/${user.uid}`));
    expect(snap.data()?.createdAt).toBeDefined();
  });

  it("survives two concurrent first sign-ins (two tabs, StrictMode)", async () => {
    await signOut(auth);
    const { user } = await signInAnonymously(auth);
    const [a, b] = await Promise.all([ensureHousehold(db, user), ensureHousehold(db, user)]);
    expect(a).toEqual(b);
    expect(a.ownerUid).toBe(user.uid);
  });
});
