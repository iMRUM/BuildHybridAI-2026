// @vitest-environment node
// Real SDK + Auth and Firestore emulators + the real rules: the shell's sign-in → household path.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { deleteApp, initializeApp } from "firebase/app";
import { connectAuthEmulator, getAuth, signInAnonymously, signOut } from "firebase/auth";
import { connectFirestoreEmulator, doc, getDoc, getFirestore, setDoc, terminate } from "firebase/firestore";
import { initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { ensureHousehold, ensureProfile, resolveHousehold } from "../src/household/household";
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
      id: user.uid,
      myRole: "primary",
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

describe("resolveHousehold and ensureProfile (emulators)", () => {
  let env: RulesTestEnvironment;
  beforeAll(async () => {
    env = await initializeTestEnvironment({
      projectId: "hearthguard-2026",
      firestore: { host: firestoreHost().host, port: firestoreHost().port },
    });
  });
  afterAll(async () => {
    await env.cleanup();
  });

  async function signedIn(name: string) {
    const a = initializeApp({ apiKey: "demo-key", projectId: "hearthguard-2026" }, name);
    const au = getAuth(a);
    const d = getFirestore(a);
    connectAuthEmulator(au, `http://${authHost().host}:${authHost().port}`, { disableWarnings: true });
    connectFirestoreEmulator(d, firestoreHost().host, firestoreHost().port);
    const { user } = await signInAnonymously(au);
    return {
      user,
      d,
      done: async () => {
        await signOut(au);
        await terminate(d);
        await deleteApp(a);
      },
    };
  }

  it("joined: returns the joined household with the member's role", async () => {
    const s = await signedIn("res-joined");
    try {
      await env.withSecurityRulesDisabled(async (ctx) => {
        const a = ctx.firestore();
        await setDoc(doc(a, "households/o-joined"), {
          ownerUid: "o-joined",
          members: { "o-joined": "primary", [s.user.uid]: "secondary" },
          anonymous: false,
        });
        await setDoc(doc(a, `users/${s.user.uid}`), { householdId: "o-joined", role: "secondary" });
      });
      const h = await resolveHousehold(s.d, s.user);
      expect(h.id).toBe("o-joined");
      expect(h.myRole).toBe("secondary");
      expect(h.ownerUid).toBe("o-joined");
    } finally {
      await s.done();
    }
  });

  it("stale: falls back to the own household when removed", async () => {
    const s = await signedIn("res-stale");
    try {
      await env.withSecurityRulesDisabled(async (ctx) => {
        const a = ctx.firestore();
        await setDoc(doc(a, "households/o-stale"), {
          ownerUid: "o-stale",
          members: { "o-stale": "primary" },
          anonymous: false,
        });
        await setDoc(doc(a, `users/${s.user.uid}`), { householdId: "o-stale", role: "secondary" });
      });
      const h = await resolveHousehold(s.d, s.user);
      expect(h.id).toBe(s.user.uid);
      expect(h.myRole).toBe("primary");
      expect((await getDoc(doc(s.d, `households/${s.user.uid}`))).exists()).toBe(true);
    } finally {
      await s.done();
    }
  });

  it("no join: returns the own household", async () => {
    const s = await signedIn("res-none");
    try {
      const h = await resolveHousehold(s.d, s.user);
      expect(h).toMatchObject({ id: s.user.uid, myRole: "primary", ownerUid: s.user.uid });
    } finally {
      await s.done();
    }
  });

  it("ensureProfile writes once and does not overwrite", async () => {
    const s = await signedIn("res-profile");
    try {
      await ensureHousehold(s.d, s.user);
      const hid = s.user.uid;
      await ensureProfile(s.d, hid, { uid: s.user.uid, displayName: null, isAnonymous: true });
      const path = `households/${hid}/members/${s.user.uid}`;
      expect((await getDoc(doc(s.d, path))).data()?.displayName).toBe("Guest");
      await ensureProfile(s.d, hid, { uid: s.user.uid, displayName: "Other", isAnonymous: false });
      expect((await getDoc(doc(s.d, path))).data()?.displayName).toBe("Guest");
    } finally {
      await s.done();
    }
  });
});
