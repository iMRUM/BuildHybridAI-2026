import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { initializeApp, getApps } from "firebase-admin/app";
import { getFirestore, Timestamp, type Firestore } from "firebase-admin/firestore";
import { GUEST_MAX_AGE_MS, sweepGuestHouseholds, type SweepDeps } from "../src/guestSweep.js";

const PROJECT = "hearthguard-2026";
const NOW = 20_000_000_000;
const OLD = Timestamp.fromMillis(NOW - GUEST_MAX_AGE_MS - 60_000);
const FRESH = Timestamp.fromMillis(NOW - 60_000);
let db: Firestore;

beforeAll(() => {
  if (!getApps().length) initializeApp({ projectId: PROJECT });
  db = getFirestore();
});

beforeEach(async () => {
  const host = process.env.FIRESTORE_EMULATOR_HOST;
  if (!host) throw new Error("FIRESTORE_EMULATOR_HOST is not set; run through emulators:exec");
  const res = await fetch(`http://${host}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: "DELETE" });
  if (!res.ok) throw new Error(`clear failed: ${res.status}`);
});

async function household(hid: string, anonymous: boolean, createdAt: Timestamp | null) {
  const ref = db.doc(`households/${hid}`);
  await ref.set({ ownerUid: hid, members: { [hid]: "primary" }, anonymous, ...(createdAt ? { createdAt } : {}) });
  await ref.collection("sources").doc("demo-kitchen").set({ name: "Kitchen camera" });
  await ref.collection("events").doc("e1").set({ ruleName: "Unattended fire" });
}

function fakeDeps(over: Partial<SweepDeps> = {}) {
  const users: string[] = [];
  const prefixes: string[] = [];
  const deps: SweepDeps = {
    now: () => NOW,
    deleteUser: async (uid) => void users.push(uid),
    deleteFiles: async (p) => void prefixes.push(p),
    ...over,
  };
  return { deps, users, prefixes };
}

const exists = async (path: string) => (await db.doc(path).get()).exists;

describe("sweepGuestHouseholds (emulator)", () => {
  it("deletes guest households older than 24 h with their data, files and guest account; keeps the rest", async () => {
    await household("old1", true, OLD);
    await household("nodate", true, null);
    await household("fresh", true, FRESH);
    await household("owner", false, OLD);
    const { deps, users, prefixes } = fakeDeps();

    const r = await sweepGuestHouseholds(db, deps);

    expect(r).toEqual({ deleted: 2, kept: 1, failed: 0 });
    for (const hid of ["old1", "nodate"]) {
      expect(await exists(`households/${hid}`)).toBe(false);
      expect(await exists(`households/${hid}/sources/demo-kitchen`)).toBe(false);
      expect(await exists(`households/${hid}/events/e1`)).toBe(false);
    }
    expect(await exists("households/fresh")).toBe(true);
    expect(await exists("households/owner")).toBe(true);
    expect(await exists("households/owner/events/e1")).toBe(true);
    expect(users.sort()).toEqual(["nodate", "old1"]);
    expect(prefixes.sort()).toEqual(["households/nodate/", "households/old1/"]);
  });

  it("pages through many guest households", async () => {
    for (const hid of ["a", "b", "c"]) await household(hid, true, OLD);
    await household("f", true, FRESH);
    const r = await sweepGuestHouseholds(db, fakeDeps().deps, { pageSize: 2 });
    expect(r).toEqual({ deleted: 3, kept: 1, failed: 0 });
  });

  it("counts an already-deleted guest account as done, and carries on past a failure", async () => {
    await household("gone", true, OLD);
    await household("bad", true, OLD);
    await household("ok", true, OLD);
    const { deps } = fakeDeps({
      deleteUser: async (uid) => {
        if (uid === "gone") throw Object.assign(new Error("no user"), { code: "auth/user-not-found" });
        if (uid === "bad") throw new Error("boom");
      },
    });
    const r = await sweepGuestHouseholds(db, deps);
    expect(r).toEqual({ deleted: 2, kept: 0, failed: 1 });
    expect(await exists("households/ok")).toBe(false);
  });

  it("stops after maxPerRun deletions", async () => {
    for (const hid of ["a", "b", "c"]) await household(hid, true, OLD);
    const r = await sweepGuestHouseholds(db, fakeDeps().deps, { maxPerRun: 2 });
    expect(r.deleted).toBe(2);
  });
});
