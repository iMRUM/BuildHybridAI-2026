// @vitest-environment node
// Real SDK + Auth and Firestore emulators + the real rules: the shell's sign-in → household path.
import { afterAll, describe, expect, it } from "vitest";
import { deleteApp, initializeApp } from "firebase/app";
import { connectAuthEmulator, getAuth, signInAnonymously, signOut } from "firebase/auth";
import { connectFirestoreEmulator, doc, getDoc, getFirestore, terminate } from "firebase/firestore";
import { ensureHousehold } from "../src/household/household";
import { DEFAULT_SETTINGS } from "../src/rules/model";
import { authHost, firestoreHost } from "./emulatorHosts";

const app = initializeApp({ apiKey: "demo-key", projectId: "hearthguard-2026" }, "emulator-test");
const auth = getAuth(app);
const db = getFirestore(app);
connectAuthEmulator(auth, `http://${authHost().host}:${authHost().port}`, { disableWarnings: true });
connectFirestoreEmulator(db, firestoreHost().host, firestoreHost().port);

afterAll(async () => {
  await signOut(auth);
  await terminate(db);
  await deleteApp(app);
});

describe("guest sign-in → household (emulators)", () => {
  it("creates the guest's household once and reads it back", async () => {
    const { user } = await signInAnonymously(auth);
    const first = await ensureHousehold(db, user);
    expect(first).toEqual({
      ownerUid: user.uid,
      members: { [user.uid]: "primary" },
      anonymous: true,
      settings: DEFAULT_SETTINGS,
    });
    const again = await ensureHousehold(db, user);
    expect(again).toEqual(first);
    const snap = await getDoc(doc(db, `households/${user.uid}`));
    expect(snap.data()?.createdAt).toBeDefined();
  });

  it("survives two concurrent first calls (StrictMode's double effect)", async () => {
    // Own app instance: switching users on one instance mid-test is not what the app does.
    const app2 = initializeApp({ apiKey: "demo-key", projectId: "hearthguard-2026" }, "emulator-test-2");
    const auth2 = getAuth(app2);
    const db2 = getFirestore(app2);
    connectAuthEmulator(auth2, `http://${authHost().host}:${authHost().port}`, { disableWarnings: true });
    connectFirestoreEmulator(db2, firestoreHost().host, firestoreHost().port);
    try {
      const { user } = await signInAnonymously(auth2);
      const [a, b] = await Promise.all([ensureHousehold(db2, user), ensureHousehold(db2, user)]);
      expect(a).toEqual(b);
      expect(a.ownerUid).toBe(user.uid);
    } finally {
      await signOut(auth2);
      await terminate(db2);
      await deleteApp(app2);
    }
  });
});
