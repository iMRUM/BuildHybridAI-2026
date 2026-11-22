// @vitest-environment node
import { readFileSync } from "node:fs";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { doc, getDoc, serverTimestamp, setDoc, type Firestore } from "firebase/firestore";
import { deleteObject, getMetadata, listAll, ref, type FirebaseStorage } from "firebase/storage";
import { firestoreHost, storageHost } from "./emulatorHosts";
import { uploadEventSnapshot } from "../src/alerts/snapshots";
import type { Action, Rule } from "../src/rules/model";
import { BUILTINS } from "../src/rules/builtins";
import { createEvent } from "../src/rules/eventsRepo";
import { createRouter, type Router } from "../src/inference/router/router";
import type { Pipeline } from "../src/triggers";
import type { LiveSource } from "../src/sources/types";
import type { CloudVerifier } from "../src/inference/cloud";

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

describe("router → Storage (P24, emulator)", () => {
  const created: string[] = [];
  afterEach(async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      for (const id of created.splice(0)) {
        await deleteObject(ref(ctx.storage(), `${dir(id)}/snapshot.jpg`)).catch((err) => {
          if (err?.code !== "storage/object-not-found") throw err;
        });
      }
    });
  });

  /** A real router on the emulator: fire seen with a person present → fire-attended, written at once. */
  async function fireAttended(actions: Action[]): Promise<{ router: Router; id: string }> {
    const rules: Rule[] = BUILTINS.map((r) => (r.id === "fire-attended" ? { ...r, actions, confirmInCloud: false } : r));
    const kv = new Map<string, string>();
    const router = createRouter({
      repos: {
        createEvent: async (input) => {
          const id = await createEvent(db, "alice", input);
          created.push(id);
          return id;
        },
        recordCloudVerdict: async () => {},
        failOpenEvent: async () => {},
        savePresence: async () => {},
        loadPresence: async () => [],
      },
      verifier: {} as CloudVerifier,
      device: async () => ({
        text: JSON.stringify({ peopleVisible: 1, answers: [{ q: 1, match: true, confidence: 0.97, note: "flames on the stove" }, { q: 2, match: false, confidence: 0.01, note: "" }] }),
        tokens: null,
      }),
      cloudVision: async () => ({ text: "", tokens: null }),
      availability: async () => "available",
      kv: { get: (k) => kv.get(k) ?? null, set: (k, v) => void kv.set(k, v), remove: (k) => void kv.delete(k) },
      uploadSnapshot: (id, acts, blob) => uploadEventSnapshot({ db, storage }, "alice", id, acts, blob),
    });
    router.setRules(rules);
    await router.start();
    let onFrame: ((c: unknown) => void) | null = null;
    const pipeline = { on: (type: string, cb: (c: unknown) => void) => ((type === "frame-candidate" && (onFrame = cb)), () => {}), boost: () => {} } as unknown as Pipeline;
    const source = { id: "camA", name: "Cam", room: "Kitchen", kind: "file", modalities: ["video"], status: () => "live", start: async () => ({}) as MediaStream, stop: () => {}, onStatus: () => () => {} } as unknown as LiveSource;
    router.attach({ source, pipeline });
    const at = Date.now();
    onFrame!({ sourceId: "camA", sourceName: "Cam", room: "Kitchen", reason: "motion", at, jpeg: jpegBlob(), changedFraction: 0.1, recentFrames: () => [jpegBlob()] });
    await vi.waitFor(() => expect(created).toHaveLength(1), { timeout: 5000 });
    return { router, id: created[0] };
  }

  it("a push rule's event ends with its snapshot in Storage", async () => {
    const { router, id } = await fireAttended(pushActions);
    await vi.waitFor(() => expect(router.stats.snapshot().log.some((d) => d.kind === "snapshot")).toBe(true), { timeout: 5000 });
    expect(router.stats.snapshot().log.find((d) => d.kind === "snapshot")).toMatchObject({ outcome: "confirmed" });
    const path = (await getDoc(doc(db, dir(id)))).data()?.snapshotPath;
    expect(path).toBe(`${dir(id)}/snapshot.jpg`);
    expect(await getMetadata(ref(storage, path))).toMatchObject({ contentType: "image/jpeg", size: 4 });
    router.stop();
  });

  it("a cat → bark event uploads nothing", async () => {
    const { router, id } = await fireAttended(soundActions);
    await new Promise((r) => setTimeout(r, 500));
    expect((await getDoc(doc(db, dir(id)))).data()?.snapshotPath).toBeNull();
    expect((await listAll(ref(storage, dir(id)))).items).toHaveLength(0);
    expect(router.stats.snapshot().log.some((d) => d.kind === "snapshot")).toBe(false);
    router.stop();
  });
});
