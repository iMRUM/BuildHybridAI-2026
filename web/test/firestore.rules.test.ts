// @vitest-environment node
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import { deleteDoc, doc, getDoc, serverTimestamp, setDoc, updateDoc } from "firebase/firestore";

let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "hearthguard-2026",
    firestore: {
      rules: readFileSync(new URL("../../firestore.rules", import.meta.url), "utf8"),
      host: "127.0.0.1",
      port: 8080,
    },
  });
});
afterAll(async () => env?.cleanup());
beforeEach(async () => env.clearFirestore());

const google = (uid: string) =>
  env.authenticatedContext(uid, { firebase: { sign_in_provider: "google.com" } }).firestore();
const anon = (uid: string) =>
  env.authenticatedContext(uid, { firebase: { sign_in_provider: "anonymous" } }).firestore();

const household = (uid: string, anonymous: boolean) => ({
  ownerUid: uid,
  members: { [uid]: "owner" },
  anonymous,
  createdAt: serverTimestamp(),
});

describe("households", () => {
  it("lets a user read their own household before it exists", async () => {
    await assertSucceeds(getDoc(doc(google("alice"), "households/alice")));
  });

  it("lets a Google user create and read their own household", async () => {
    const db = google("alice");
    await assertSucceeds(setDoc(doc(db, "households/alice"), household("alice", false)));
    await assertSucceeds(getDoc(doc(db, "households/alice")));
  });

  it("lets a guest create their own household flagged anonymous", async () => {
    await assertSucceeds(setDoc(doc(anon("guest"), "households/guest"), household("guest", true)));
  });

  it("rejects a wrong anonymous flag", async () => {
    await assertFails(setDoc(doc(anon("guest"), "households/guest"), household("guest", false)));
    await assertFails(setDoc(doc(google("alice"), "households/alice"), household("alice", true)));
  });

  it("hides a household from other users", async () => {
    await assertSucceeds(setDoc(doc(google("alice"), "households/alice"), household("alice", false)));
    await assertFails(getDoc(doc(google("bob"), "households/alice")));
  });

  it("rejects creating someone else's household", async () => {
    await assertFails(setDoc(doc(google("alice"), "households/bob"), household("bob", false)));
    await assertFails(setDoc(doc(google("alice"), "households/bob"), household("alice", false)));
  });

  it("rejects extra members at create", async () => {
    await assertFails(
      setDoc(doc(google("alice"), "households/alice"), {
        ...household("alice", false),
        members: { alice: "owner", bob: "owner" },
      }),
    );
  });

  it("rejects extra keys at create", async () => {
    await assertFails(
      setDoc(doc(google("alice"), "households/alice"), { ...household("alice", false), foo: 1 }),
    );
  });

  it("rejects a client-chosen createdAt", async () => {
    await assertFails(
      setDoc(doc(google("alice"), "households/alice"), { ...household("alice", false), createdAt: new Date(0) }),
    );
  });

  it("denies update and delete for now", async () => {
    const db = google("alice");
    await assertSucceeds(setDoc(doc(db, "households/alice"), household("alice", false)));
    await assertFails(updateDoc(doc(db, "households/alice"), { anonymous: false }));
    await assertFails(deleteDoc(doc(db, "households/alice")));
  });

  it("denies signed-out access", async () => {
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), "households/alice")));
  });
});

describe("everything else", () => {
  it("is denied", async () => {
    const db = google("alice");
    await assertFails(setDoc(doc(db, "other/x"), { a: 1 }));
    await assertFails(getDoc(doc(db, "other/x")));
  });
});
