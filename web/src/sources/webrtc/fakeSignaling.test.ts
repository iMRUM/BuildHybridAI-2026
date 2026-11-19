import { describe, expect, it, vi } from "vitest";
import { createFakeSignaling } from "./fakeSignaling.test-util";
import type { Cand, SessionDoc } from "./signaling";

const offer = { type: "offer" as const, sdp: "o" };
const answer = { type: "answer" as const, sdp: "a" };
const start = (id: string) => ({ sessionId: id, offer, nodeUid: "u1", camera: "rear" as const });
const cand = (sessionId: string, candidate = "c1", restart = 0): Cand => ({
  sessionId,
  restart,
  candidate,
  sdpMid: "0",
  sdpMLineIndex: 0,
});

describe("fake signaling store", () => {
  it("startSession notifies watchers and clears candidates", async () => {
    const f = createFakeSignaling();
    const seen: (SessionDoc | null)[] = [];
    f.store.watchSession((s) => seen.push(s));
    await f.store.startSession(start("s1"));
    await f.store.addCandidate("node", cand("s1"));
    await f.store.addCandidate("hub", cand("s1"));
    await f.store.startSession(start("s2"));
    expect(f.candidates("node")).toEqual([]);
    expect(f.candidates("hub")).toEqual([]);
    expect(seen.map((s) => s?.sessionId ?? null)).toEqual([null, "s1", "s2"]);
    expect(f.current()).toMatchObject({ sessionId: "s2", answer: null, restart: 0 });
  });

  it("setAnswer with a stale sessionId returns false and leaves answer null", async () => {
    const f = createFakeSignaling();
    await f.store.startSession(start("s2"));
    expect(await f.store.setAnswer("s1", 0, answer)).toBe(false);
    expect(f.current()?.answer).toBeNull();
  });

  it("setAnswer with a stale restart returns false; matching one writes", async () => {
    const f = createFakeSignaling();
    await f.store.startSession(start("s1"));
    await f.store.restartSession("s1", offer, 1, "front");
    expect(await f.store.setAnswer("s1", 0, answer)).toBe(false);
    expect(f.current()?.answer).toBeNull();
    expect(await f.store.setAnswer("s1", 1, answer)).toBe(true);
    expect(f.current()).toMatchObject({ answer, restart: 1, camera: "front" });
  });

  it("setAnswer is first-writer-wins: a second answer returns false and keeps the first", async () => {
    const f = createFakeSignaling();
    await f.store.startSession(start("s1"));
    expect(await f.store.setAnswer("s1", 0, answer)).toBe(true);
    expect(await f.store.setAnswer("s1", 0, { type: "answer", sdp: "b" })).toBe(false);
    expect(f.current()?.answer).toEqual(answer);
  });

  it("restartSession clears the answer", async () => {
    const f = createFakeSignaling();
    await f.store.startSession(start("s1"));
    await f.store.setAnswer("s1", 0, answer);
    await f.store.restartSession("s1", offer, 1, "rear");
    expect(f.current()).toMatchObject({ answer: null, restart: 1 });
  });

  it("watchCandidates filters by side and sessionId, delivering each once", async () => {
    const f = createFakeSignaling();
    await f.store.startSession(start("s1"));
    await f.store.addCandidate("node", cand("s1", "early"));
    const got = vi.fn();
    f.store.watchCandidates("node", "s1", got);
    await f.store.addCandidate("node", cand("s1", "late"));
    await f.store.addCandidate("hub", cand("s1", "hub"));
    await f.store.addCandidate("node", cand("other", "other"));
    expect(got.mock.calls.map((c) => c[0].candidate)).toEqual(["early", "late"]);
  });

  it("addCandidate skips an empty candidate", async () => {
    const f = createFakeSignaling();
    await f.store.addCandidate("node", cand("s1", ""));
    expect(f.candidates("node")).toEqual([]);
  });

  it("endSession with a stale id is a no-op; the matching id deletes", async () => {
    const f = createFakeSignaling();
    await f.store.startSession(start("s2"));
    await f.store.endSession("s1");
    expect(f.current()?.sessionId).toBe("s2");
    await f.store.endSession("s2");
    expect(f.current()).toBeNull();
  });

  it("does not call a session watcher unsubscribed by another watcher during the same emit", async () => {
    const f = createFakeSignaling();
    const late = vi.fn();
    let offLate = () => {};
    f.store.watchSession((s) => {
      if (s) offLate();
    });
    offLate = f.store.watchSession(late);
    late.mockClear();
    await f.store.startSession(start("s1"));
    expect(late).not.toHaveBeenCalled();
  });

  it("does not call a candidate watcher unsubscribed by another watcher during the same emit", async () => {
    const f = createFakeSignaling();
    const late = vi.fn();
    let offLate = () => {};
    f.store.watchCandidates("hub", "s1", () => offLate());
    offLate = f.store.watchCandidates("hub", "s1", late);
    await f.store.addCandidate("hub", cand("s1"));
    expect(late).not.toHaveBeenCalled();
  });
});
