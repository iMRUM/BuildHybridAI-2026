// @vitest-environment node
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { doc, getDoc, serverTimestamp, setDoc, type Firestore } from "firebase/firestore";
import { deleteObject, getMetadata, listAll, ref, type FirebaseStorage } from "firebase/storage";
import { firestoreHost, storageHost } from "./emulatorHosts";
import { uploadEventClip } from "../src/alerts/clips";
import type { Action } from "../src/rules/model";

let env: RulesTestEnvironment;
const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const pushActions: Action[] = [{ type: "push" }];
const escActions: Action[] = [{ type: "push" }, { type: "siren" }, { type: "escalate" }];
const dir = (e: string) => `households/alice/events/${e}`;

const event = (actions: Action[]) => ({
  ruleId: "unattended-fire",
  ruleName: "Unattended fire",
  ruleKind: "builtin",
  severity: "critical",
  modality: "visual",
  sourceId: "camA",
  sourceName: "Cam",
  room: "Kitchen",
  device: { match: true, confidence: 0.9, personPresent: false, note: "n", latencyMs: 10 },
  cloud: null,
  status: "pending",
  alertText: null,
  actions,
  unattended: true,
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
    for (const e of ["ePush", "eEsc"]) {
      await deleteObject(ref(ctx.storage(), `${dir(e)}/clip.webm`)).catch((err) => {
        if (err?.code !== "storage/object-not-found") throw err;
      });
    }
    await ctx.firestore().doc("households/alice").set({ members: { alice: "primary" } });
  });
  const alice = env.authenticatedContext("alice");
  db = alice.firestore() as unknown as Firestore;
  storage = alice.storage() as unknown as FirebaseStorage;
  await setDoc(doc(db, dir("ePush")), event(pushActions));
  await setDoc(doc(db, dir("eEsc")), event(escActions));
});

const webm = () => new Blob([new Uint8Array([0x1a, 0x45, 0xdf, 0xa3])], { type: "video/webm;codecs=vp8" });

describe("uploadEventClip (emulator)", () => {
  it("uploads for an escalate event and records clipPath", async () => {
    const r = await uploadEventClip({ db, storage }, "alice", "eEsc", escActions, webm());
    expect(r).toBe(`${dir("eEsc")}/clip.webm`);
    expect((await getDoc(doc(db, dir("eEsc")))).data()?.clipPath).toBe(r);
    expect((await getMetadata(ref(storage, r!))).contentType).toMatch(/^video\/webm/);
  });

  it("skips a push-only event", async () => {
    expect(await uploadEventClip({ db, storage }, "alice", "ePush", pushActions, webm())).toBeNull();
    expect((await getDoc(doc(db, dir("ePush")))).data()?.clipPath).toBeNull();
    expect((await listAll(ref(storage, dir("ePush")))).items).toHaveLength(0);
  });
});
