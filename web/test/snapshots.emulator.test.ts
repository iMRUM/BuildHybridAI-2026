// @vitest-environment node
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { doc, getDoc, serverTimestamp, setDoc, type Firestore } from "firebase/firestore";
import { deleteObject, listAll, ref, type FirebaseStorage } from "firebase/storage";
import { firestoreHost, storageHost } from "./emulatorHosts";
import { uploadEventSnapshot } from "../src/alerts/snapshots";
import type { Action } from "../src/rules/model";

let env: RulesTestEnvironment;
const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const soundActions: Action[] = [{ type: "sound", sound: "bark", on: "detecting" }];
const pushActions: Action[] = [{ type: "push" }];
const dir = (e: string) => `households/alice/events/${e}`;

const event = (actions: Action[]) => ({
  ruleId: "r1",
  ruleName: "Rule",
  ruleKind: "custom",
  severity: "info",
  modality: "visual",
  sourceId: "camA",
  sourceName: "Cam",
  room: "Kitchen",
  device: { match: true, confidence: 0.9, personPresent: false, note: "n", latencyMs: 10 },
  cloud: null,
  status: "pending",
  alertText: null,
  actions,
  unattended: null,
  snapshotPath: null,
  clipPath: null,
  createdAt: serverTimestamp(),
  ack: null,
  notifiedAt: null,
  escalatedAt: null,
});

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "hearthguard-2026",
    firestore: { rules: read("../../firestore.rules"), ...firestoreHost() },
    storage: { rules: read("../../storage.rules"), ...storageHost() },
  });
});
afterAll(async () => env?.cleanup());

let db: Firestore;
let storage: FirebaseStorage;
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    // clearStorage() skips nested objects, so delete ours explicitly.
    for (const e of ["eSound", "ePush"]) {
      for (const f of ["snapshot.jpg", "snapshot.png"]) {
        await deleteObject(ref(ctx.storage(), `${dir(e)}/${f}`)).catch((err) => {
          if (err?.code !== "storage/object-not-found") throw err;
        });
      }
    }
    await ctx.firestore().doc("households/alice").set({ members: { alice: "primary" } });
  });
  const alice = env.authenticatedContext("alice");
  db = alice.firestore() as unknown as Firestore;
  storage = alice.storage() as unknown as FirebaseStorage;
  await setDoc(doc(db, dir("eSound")), event(soundActions));
  await setDoc(doc(db, dir("ePush")), event(pushActions));
});

const jpegBlob = () => new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], { type: "image/jpeg" });

describe("uploadEventSnapshot (emulator)", () => {
  it("skips a sound-only event", async () => {
    const r = await uploadEventSnapshot({ db, storage }, "alice", "eSound", soundActions, jpegBlob());
    expect(r).toBeNull();
    expect((await listAll(ref(storage, dir("eSound")))).items).toHaveLength(0);
    expect((await getDoc(doc(db, dir("eSound")))).data()?.snapshotPath).toBeNull();
  });

  it("uploads for a push event and records the path", async () => {
    const r = await uploadEventSnapshot({ db, storage }, "alice", "ePush", pushActions, jpegBlob());
    expect(r).toBe(`${dir("ePush")}/snapshot.jpg`);
    expect((await listAll(ref(storage, dir("ePush")))).items).toHaveLength(1);
    expect((await getDoc(doc(db, dir("ePush")))).data()?.snapshotPath).toBe(r);
  });
});
