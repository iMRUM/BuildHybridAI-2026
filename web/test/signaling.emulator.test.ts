// @vitest-environment node
// firestoreSignaling against the Firestore emulator with the real rules, signed in as primary alice.
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { doc, getDoc, getDocs, collection, setDoc, type Firestore } from "firebase/firestore";
import { firestoreHost } from "./emulatorHosts";
import { firestoreSignaling } from "../src/sources/webrtc/firestoreSignaling";
import { firestoreSourcesRepo } from "../src/sources/manager";
import type { Cand, SessionDoc, SignalingStore } from "../src/sources/webrtc/signaling";

let env: RulesTestEnvironment;
let db: Firestore;
let store: SignalingStore;
const src = "households/alice/sources/cam";
const offer = { type: "offer" as const, sdp: "o" };
const answer = { type: "answer" as const, sdp: "a" };
const start = (id: string) => ({ sessionId: id, offer, nodeUid: "alice", camera: "rear" as const });
const cand = (sessionId: string, candidate = "c1", restart = 0): Cand => ({
  sessionId,
  restart,
  candidate,
  sdpMid: "0",
  sdpMLineIndex: 0,
});
const currentData = async () => (await getDoc(doc(db, `${src}/session/current`))).data();

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "hearthguard-2026",
    firestore: { rules: readFileSync(new URL("../../firestore.rules", import.meta.url), "utf8"), ...firestoreHost() },
  });
});
afterAll(async () => env?.cleanup());

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const a = ctx.firestore();
    await setDoc(doc(a, "households/alice"), { ownerUid: "alice", members: { alice: "primary" } });
    await setDoc(doc(a, src), { name: "Cam", kind: "webrtc" });
  });
  db = env.authenticatedContext("alice").firestore() as unknown as Firestore;
  store = firestoreSignaling(db, "alice", "cam");
});

describe("firestoreSignaling (emulator)", () => {
  it("startSession writes current, notifies watchers, clears old candidates", async () => {
    await store.startSession(start("s1"));
    await store.addCandidate("node", cand("s1"));
    await store.addCandidate("hub", cand("s1"));
    const seen: (SessionDoc | null)[] = [];
    const unsub = store.watchSession((s) => seen.push(s));
    await vi.waitFor(() => expect(seen.at(-1)?.sessionId).toBe("s1"));
    await store.startSession(start("s2"));
    await vi.waitFor(() => expect(seen.at(-1)?.sessionId).toBe("s2"));
    unsub();
    expect(seen.at(-1)).toEqual({ ...start("s2"), answer: null, restart: 0 });
    expect((await getDocs(collection(db, `${src}/nodeCandidates`))).size).toBe(0);
    expect((await getDocs(collection(db, `${src}/hubCandidates`))).size).toBe(0);
  });

  it("setAnswer with a stale sessionId returns false and leaves answer null", async () => {
    await store.startSession(start("s2"));
    expect(await store.setAnswer("s1", 0, answer)).toBe(false);
    expect((await currentData())?.answer).toBeNull();
  });

  it("setAnswer with a stale restart returns false; matching restart writes", async () => {
    await store.startSession(start("s1"));
    await store.restartSession("s1", offer, 1, "front");
    expect(await store.setAnswer("s1", 0, answer)).toBe(false);
    expect((await currentData())?.answer).toBeNull();
    expect(await store.setAnswer("s1", 1, answer)).toBe(true);
    expect(await currentData()).toMatchObject({ answer, restart: 1, camera: "front" });
  });

  it("setAnswer is first-writer-wins: a second answer returns false and keeps the first", async () => {
    await store.startSession(start("s1"));
    expect(await store.setAnswer("s1", 0, answer)).toBe(true);
    expect(await store.setAnswer("s1", 0, { type: "answer", sdp: "b" })).toBe(false);
    expect((await currentData())?.answer).toEqual(answer);
  });

  it("removing a webrtc source also deletes its session and candidates", async () => {
    await store.startSession(start("s1"));
    await store.addCandidate("node", cand("s1"));
    await store.addCandidate("hub", cand("s1"));
    await firestoreSourcesRepo(db, "alice").remove("cam", "webrtc");
    expect((await getDoc(doc(db, src))).exists()).toBe(false);
    expect((await getDoc(doc(db, `${src}/session/current`))).exists()).toBe(false);
    expect((await getDocs(collection(db, `${src}/nodeCandidates`))).size).toBe(0);
    expect((await getDocs(collection(db, `${src}/hubCandidates`))).size).toBe(0);
    // A phone still running cannot bring the session back: the source is gone.
    await expect(store.startSession(start("s2"))).rejects.toMatchObject({ code: "permission-denied" });
  });

  it("watchSession reports listener errors to onError", async () => {
    const other = firestoreSignaling(env.authenticatedContext("mallory").firestore() as unknown as Firestore, "alice", "cam");
    const onError = vi.fn();
    const unsub = other.watchSession(() => {}, onError);
    await vi.waitFor(() => expect(onError).toHaveBeenCalledWith(expect.objectContaining({ code: "permission-denied" })));
    unsub();
    const onCandError = vi.fn();
    const unsubC = other.watchCandidates("node", "s1", () => {}, onCandError);
    await vi.waitFor(() => expect(onCandError).toHaveBeenCalledWith(expect.objectContaining({ code: "permission-denied" })));
    unsubC();
  });

  it("restartSession clears the answer", async () => {
    await store.startSession(start("s1"));
    expect(await store.setAnswer("s1", 0, answer)).toBe(true);
    await store.restartSession("s1", offer, 1, "rear");
    expect(await currentData()).toMatchObject({ answer: null, restart: 1 });
  });

  it("watchCandidates filters by side and sessionId, delivering each once", async () => {
    await store.startSession(start("s1"));
    await store.addCandidate("node", cand("s1", "early"));
    const got: string[] = [];
    const unsub = store.watchCandidates("node", "s1", (c) => got.push(c.candidate));
    await store.addCandidate("node", cand("s1", "late"));
    await store.addCandidate("hub", cand("s1", "hub"));
    await store.addCandidate("node", cand("other", "other"));
    await vi.waitFor(() => expect(got.sort()).toEqual(["early", "late"]));
    await new Promise((r) => setTimeout(r, 200));
    unsub();
    expect(got.sort()).toEqual(["early", "late"]);
  });

  it("addCandidate skips an empty candidate", async () => {
    await store.addCandidate("node", cand("s1", ""));
    expect((await getDocs(collection(db, `${src}/nodeCandidates`))).size).toBe(0);
  });

  it("endSession with a stale id is a no-op; the matching id deletes", async () => {
    await store.startSession(start("s2"));
    await store.endSession("s1");
    expect((await currentData())?.sessionId).toBe("s2");
    await store.endSession("s2");
    expect(await currentData()).toBeUndefined();
  });
});
