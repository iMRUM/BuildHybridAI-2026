import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CommandChannel } from "./commands";
import { createFakePeerPair, FakeMediaStream, FakeMediaTrack, FakePeer } from "./fakePeer.test-util";
import { createFakeSignaling } from "./fakeSignaling.test-util";
import { NodeSession, type NodeState } from "./nodeSession";
import { ICE_SERVERS, type Camera, type SignalingStore } from "./signaling";

const flush = () => vi.advanceTimersByTimeAsync(0);

function setup() {
  const sig = createFakeSignaling();
  const store: SignalingStore = { ...sig.store };
  const spies = {
    startSession: vi.spyOn(store, "startSession"),
    restartSession: vi.spyOn(store, "restartSession"),
    endSession: vi.spyOn(store, "endSession"),
  };
  const { factory, peers } = createFakePeerPair();
  const streams: FakeMediaStream[] = [];
  const getMedia = vi.fn(async (_camera: Camera) => {
    const s = new FakeMediaStream([new FakeMediaTrack("video"), new FakeMediaTrack("audio")]);
    streams.push(s);
    return s as unknown as MediaStream;
  });
  let n = 0;
  const win = new EventTarget();
  const doc = Object.assign(new EventTarget(), { visibilityState: "visible" as DocumentVisibilityState });
  const session = new NodeSession({
    signaling: store,
    uid: "u1",
    getMedia,
    createPeer: factory,
    newId: () => `s${++n}`,
    win,
    doc,
  });
  const states: NodeState[] = [];
  session.onState((s) => states.push(s));
  const node = () => peers[peers.length - 1];
  /** Plays the hub: answers whatever offer is current. */
  const answer = async () => {
    const cur = sig.current()!;
    await store.setAnswer(cur.sessionId, cur.restart, { type: "answer", sdp: `hub-answer-${cur.restart}` });
    await flush();
  };
  const goLive = async () => {
    await answer();
    node().setConnectionState("connected");
  };
  return { sig, store, spies, peers, node, streams, getMedia, win, doc, session, states, answer, goLive };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("NodeSession", () => {
  it("start writes a session with the offer and camera, adds tracks and a cmd channel, and goes connecting", async () => {
    const t = setup();
    const stream = await t.session.start("rear");
    expect(stream).toBe(t.streams[0]);
    expect(t.getMedia).toHaveBeenCalledWith("rear");
    expect(t.sig.current()).toMatchObject({
      sessionId: "s1",
      offer: { type: "offer", sdp: "fake-offer-1" },
      answer: null,
      nodeUid: "u1",
      camera: "rear",
      restart: 0,
    });
    const pc = t.node();
    expect(pc.config).toEqual({ iceServers: ICE_SERVERS });
    expect(pc.addedTracks.map((a) => a.track)).toEqual(t.streams[0].getTracks());
    expect(pc.channels.map((c) => [c.label, c.options])).toEqual([["cmd", { ordered: true }]]);
    expect(t.session.state()).toBe("connecting");
  });

  it("trickles its candidates to nodeCandidates, skipping end-of-candidates", async () => {
    const t = setup();
    await t.session.start("rear");
    t.node().emitCandidate("cand-a");
    t.node().emitCandidate(null);
    await flush();
    expect(t.sig.candidates("node")).toEqual([
      { sessionId: "s1", restart: 0, candidate: "cand-a", sdpMid: "0", sdpMLineIndex: 0 },
    ]);
  });

  it("does not let startSession wipe candidates emitted before the session was written", async () => {
    const t = setup();
    const write = t.sig.store.startSession; // the unspied original
    t.spies.startSession.mockImplementation(async (s) => {
      t.node().emitCandidate("early"); // gathered while the session write is in flight
      await write(s);
    });
    await t.session.start("rear");
    await flush();
    expect(t.sig.candidates("node").map((c) => c.candidate)).toEqual(["early"]);
  });

  it("applies the hub answer and goes live on connected", async () => {
    const t = setup();
    await t.session.start("rear");
    await t.answer();
    expect(t.node().remoteDescription).toEqual({ type: "answer", sdp: "hub-answer-0" });
    t.node().setConnectionState("connected");
    expect(t.session.state()).toBe("live");
  });

  it("buffers hub candidates that arrive before the answer, then applies them", async () => {
    const t = setup();
    await t.session.start("rear");
    const c = { sessionId: "s1", restart: 0, candidate: "hub-c", sdpMid: "0", sdpMLineIndex: 0 };
    await t.store.addCandidate("hub", c);
    await flush();
    expect(t.node().addedCandidates).toEqual([]);
    await t.answer();
    await t.store.addCandidate("hub", { ...c, candidate: "hub-d" });
    await flush();
    expect(t.node().addedCandidates.map((x) => x?.candidate)).toEqual(["hub-c", "hub-d"]);
  });

  it("double start with the same camera opens the media once and returns the same promise", async () => {
    const t = setup();
    const a = t.session.start("rear");
    const b = t.session.start("rear");
    expect(b).toBe(a);
    await a;
    expect(await t.session.start("rear")).toBe(await a);
    expect(t.getMedia).toHaveBeenCalledTimes(1);
    expect(t.spies.startSession).toHaveBeenCalledTimes(1);
    expect(t.peers).toHaveLength(1);
  });

  it("ICE restarts after 3 s disconnected, then starts a fresh session if not connected 10 s later", async () => {
    const t = setup();
    await t.session.start("rear");
    await t.goLive();
    t.node().setConnectionState("disconnected");
    await vi.advanceTimersByTimeAsync(2999);
    expect(t.spies.restartSession).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(t.spies.restartSession).toHaveBeenCalledWith("s1", { type: "offer", sdp: "fake-offer-2" }, 1, "rear");
    expect(t.node().offers.at(-1)).toEqual({ iceRestart: true });
    expect(t.sig.current()).toMatchObject({ sessionId: "s1", restart: 1, answer: null });
    expect(t.session.state()).toBe("reconnecting");

    await vi.advanceTimersByTimeAsync(10_000);
    expect(t.sig.current()?.sessionId).toBe("s2");
    expect(t.peers).toHaveLength(2);
    expect(t.peers[0].closed).toBe(true);
    // same tracks reused: the camera is not re-opened
    expect(t.getMedia).toHaveBeenCalledTimes(1);
    expect(t.peers[1].addedTracks.map((a) => a.track)).toEqual(t.streams[0].getTracks());
    expect(t.session.state()).toBe("reconnecting");
    // old peer events no longer matter
    t.peers[0].setConnectionState("connected");
    expect(t.session.state()).toBe("reconnecting");
  });

  it("a successful ICE restart keeps the session and goes live again", async () => {
    const t = setup();
    await t.session.start("rear");
    await t.goLive();
    t.node().setConnectionState("failed");
    await flush();
    expect(t.spies.restartSession).toHaveBeenCalledTimes(1);
    await t.answer();
    expect(t.node().remoteDescription).toEqual({ type: "answer", sdp: "hub-answer-1" });
    t.node().setConnectionState("connected");
    expect(t.session.state()).toBe("live");
    await vi.advanceTimersByTimeAsync(20_000);
    expect(t.sig.current()?.sessionId).toBe("s1");
    expect(t.peers).toHaveLength(1);
  });

  it("failed triggers an immediate ICE restart", async () => {
    const t = setup();
    await t.session.start("rear");
    await t.goLive();
    t.node().setConnectionState("failed");
    await flush();
    expect(t.spies.restartSession).toHaveBeenCalledWith("s1", expect.anything(), 1, "rear");
    expect(t.session.state()).toBe("reconnecting");
  });

  it("re-opens the camera for a fresh session when the tracks have ended", async () => {
    const t = setup();
    await t.session.start("rear");
    await t.goLive();
    t.streams[0].getTracks().forEach((tr) => tr.stop());
    t.node().setConnectionState("failed");
    await vi.advanceTimersByTimeAsync(10_000);
    expect(t.getMedia).toHaveBeenCalledTimes(2);
    expect(t.getMedia).toHaveBeenLastCalledWith("rear");
    expect(t.peers[1].addedTracks.map((a) => a.track)).toEqual(t.streams[1].getTracks());
  });

  it("another sessionId in the store means taken-over: tracks stopped, peer closed, no more recovery", async () => {
    const t = setup();
    await t.session.start("rear");
    await t.goLive();
    await t.store.startSession({ sessionId: "other", offer: { type: "offer", sdp: "x" }, nodeUid: "u1", camera: "front" });
    expect(t.session.state()).toBe("taken-over");
    expect(t.streams[0].getTracks().every((tr) => tr.readyState === "ended")).toBe(true);
    expect(t.peers[0].closed).toBe(true);
    t.win.dispatchEvent(new Event("online"));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(t.peers).toHaveLength(1);
    expect(t.sig.current()?.sessionId).toBe("other");
    expect(t.spies.endSession).not.toHaveBeenCalled();
  });

  it("ignores a foreign session that is current before its own first write", async () => {
    const t = setup();
    await t.store.startSession({ sessionId: "old", offer: { type: "offer", sdp: "x" }, nodeUid: "u1", camera: "rear" });
    await t.session.start("rear");
    expect(t.session.state()).toBe("connecting");
    expect(t.sig.current()?.sessionId).toBe("s1");
  });

  it("starts a fresh session when the store shows no session while running", async () => {
    const t = setup();
    await t.session.start("rear");
    await t.goLive();
    await t.store.endSession("s1");
    await flush();
    expect(t.sig.current()?.sessionId).toBe("s2");
  });

  it("goes hub-not-answering 15 s after an offer with no answer, and keeps waiting", async () => {
    const t = setup();
    await t.session.start("rear");
    await vi.advanceTimersByTimeAsync(14_999);
    expect(t.session.state()).toBe("connecting");
    await vi.advanceTimersByTimeAsync(1);
    expect(t.session.state()).toBe("hub-not-answering");
    await t.goLive();
    expect(t.session.state()).toBe("live");
    expect(t.spies.startSession).toHaveBeenCalledTimes(1);
  });

  it("an answer within 15 s keeps the state off hub-not-answering", async () => {
    const t = setup();
    await t.session.start("rear");
    await t.answer();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(t.states).not.toContain("hub-not-answering");
  });

  it("online while reconnecting starts a fresh session", async () => {
    const t = setup();
    await t.session.start("rear");
    await t.goLive();
    t.node().setConnectionState("failed");
    await flush();
    expect(t.session.state()).toBe("reconnecting");
    t.win.dispatchEvent(new Event("online"));
    await flush();
    expect(t.sig.current()?.sessionId).toBe("s2");
  });

  it("online while live does nothing", async () => {
    const t = setup();
    await t.session.start("rear");
    await t.goLive();
    t.win.dispatchEvent(new Event("online"));
    await flush();
    expect(t.sig.current()?.sessionId).toBe("s1");
  });

  it("becoming visible when not live starts a fresh session", async () => {
    const t = setup();
    await t.session.start("rear");
    t.doc.visibilityState = "hidden";
    t.doc.dispatchEvent(new Event("visibilitychange"));
    await flush();
    expect(t.sig.current()?.sessionId).toBe("s1");
    t.doc.visibilityState = "visible";
    t.doc.dispatchEvent(new Event("visibilitychange"));
    await flush();
    expect(t.sig.current()?.sessionId).toBe("s2");
  });

  it("answers a ping, sets lastPingAt and fires onPing", async () => {
    const t = setup();
    vi.setSystemTime(1_000_000);
    await t.session.start("rear");
    const hubPeer = new FakePeer({}, []);
    hubPeer.connect(t.node());
    const hub = new CommandChannel(hubPeer.channels[0]);
    const onPing = vi.fn();
    t.session.onPing(onPing);
    expect(t.session.lastPingAt()).toBeNull();
    vi.setSystemTime(1_005_000);
    const reply = await hub.send({ type: "ping", sentAt: 7 });
    expect(reply).toMatchObject({ type: "pong", sentAt: 7 });
    expect(onPing).toHaveBeenCalledTimes(1);
    expect(t.session.lastPingAt()).toBe(1_005_000);
  });

  it("stop ends the session, stops tracks, closes the peer and goes idle", async () => {
    const t = setup();
    await t.session.start("rear");
    await t.goLive();
    await t.session.stop();
    expect(t.spies.endSession).toHaveBeenCalledWith("s1");
    expect(t.sig.current()).toBeNull();
    expect(t.streams[0].getTracks().every((tr) => tr.readyState === "ended")).toBe(true);
    expect(t.peers[0].closed).toBe(true);
    expect(t.session.state()).toBe("idle");
    // nothing reacts after stop
    t.win.dispatchEvent(new Event("online"));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(t.peers).toHaveLength(1);
    expect(t.sig.current()).toBeNull();
  });

  it("start with another camera while live opens a new session with that camera", async () => {
    const t = setup();
    await t.session.start("rear");
    await t.goLive();
    const s = await t.session.start("front");
    expect(s).toBe(t.streams[1]);
    expect(t.getMedia).toHaveBeenLastCalledWith("front");
    expect(t.streams[0].getTracks().every((tr) => tr.readyState === "ended")).toBe(true);
    expect(t.peers[0].closed).toBe(true);
    expect(t.sig.current()).toMatchObject({ sessionId: "s2", camera: "front", restart: 0 });
    expect(t.session.state()).toBe("connecting");
  });

  it("a getMedia failure goes error with the message and rejects", async () => {
    const t = setup();
    t.getMedia.mockRejectedValueOnce(new Error("NotAllowedError"));
    const errs: (string | undefined)[] = [];
    t.session.onState((s, e) => s === "error" && errs.push(e));
    await expect(t.session.start("rear")).rejects.toThrow("NotAllowedError");
    expect(t.session.state()).toBe("error");
    expect(errs).toEqual(["NotAllowedError"]);
    // a later start tries again
    await t.session.start("rear");
    expect(t.session.state()).toBe("connecting");
  });
});
