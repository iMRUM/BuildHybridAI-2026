import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CommandChannel, type Handler } from "./commands";
import { createFakePeerPair, FakeMediaStream, FakeMediaTrack, FakePeer } from "./fakePeer.test-util";
import { createFakeSignaling } from "./fakeSignaling.test-util";
import { NodeSession, type NodeState } from "./nodeSession";
import { DEFAULT_ICE_SERVERS, type Camera, type SignalingStore } from "./signaling";

const flush = () => vi.advanceTimersByTimeAsync(0);

function setup(o: { iceServers?: () => Promise<RTCIceServer[]>; handlers?: Record<string, Handler> } = {}) {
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
  /** Runs right after each peer is created, before its offer: the window before the session write. */
  const hooks: { onPeer?: (index: number) => void } = {};
  const createPeer = (cfg: RTCConfiguration) => {
    const pc = factory(cfg);
    hooks.onPeer?.(peers.length - 1);
    return pc;
  };
  let n = 0;
  const win = new EventTarget();
  const doc = Object.assign(new EventTarget(), { visibilityState: "visible" as DocumentVisibilityState });
  const session = new NodeSession({
    signaling: store,
    uid: "u1",
    getMedia,
    createPeer,
    newId: () => `s${++n}`,
    win,
    doc,
    iceServers: o.iceServers,
    handlers: o.handlers,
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
  /** Holds the next startSession until the returned release() is called. */
  const holdNextStart = () => {
    let release: () => Promise<void> = async () => {};
    spies.startSession.mockImplementationOnce(
      (s) =>
        new Promise<void>((resolve) => {
          release = async () => {
            await sig.store.startSession(s);
            resolve();
            await flush();
          };
        }),
    );
    return () => release();
  };
  return { sig, store, spies, peers, node, streams, getMedia, win, doc, session, states, answer, goLive, hooks, holdNextStart };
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
    expect(pc.config).toEqual({ iceServers: DEFAULT_ICE_SERVERS });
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

  it("the old path reconnecting during a pending ICE restart stays live (no hub-not-answering later)", async () => {
    const t = setup();
    await t.session.start("rear");
    await t.goLive();
    t.node().setConnectionState("failed");
    await flush();
    expect(t.spies.restartSession).toHaveBeenCalledTimes(1);
    t.node().setConnectionState("connected");
    expect(t.session.state()).toBe("live");
    await vi.advanceTimersByTimeAsync(15_000);
    expect(t.session.state()).toBe("live");
    expect(t.states).not.toContain("hub-not-answering");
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

  it("hub-not-answering is not terminal: a fresh session every 30 s until the hub answers", async () => {
    const t = setup();
    await t.session.start("rear");
    await vi.advanceTimersByTimeAsync(15_000);
    expect(t.session.state()).toBe("hub-not-answering");
    await vi.advanceTimersByTimeAsync(29_999);
    expect(t.spies.startSession).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(t.spies.startSession).toHaveBeenCalledTimes(2);
    expect(t.sig.current()).toMatchObject({ sessionId: "s2", answer: null });
    expect(t.session.state()).toBe("hub-not-answering");
    await vi.advanceTimersByTimeAsync(30_000);
    expect(t.sig.current()?.sessionId).toBe("s3");
    expect(t.session.state()).toBe("hub-not-answering");
    await t.goLive();
    expect(t.session.state()).toBe("live");
    await vi.advanceTimersByTimeAsync(120_000);
    expect(t.spies.startSession).toHaveBeenCalledTimes(3);
    expect(t.session.state()).toBe("live");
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

  it("answers custom handlers and still answers ping", async () => {
    const t = setup({ handlers: { "play-sound": (c) => ({ type: "played", echo: c.sound }) } });
    await t.session.start("rear");
    const hubPeer = new FakePeer({}, []);
    hubPeer.connect(t.node());
    const hub = new CommandChannel(hubPeer.channels[0]);
    expect(await hub.send({ type: "play-sound", sound: "bark" })).toMatchObject({ type: "played", echo: "bark" });
    expect(await hub.send({ type: "ping", sentAt: 1 })).toMatchObject({ type: "pong" });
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

  describe("camera removed on the hub", () => {
    const denied = { code: "permission-denied", message: "Missing or insufficient permissions." };
    const REMOVED = "This camera was removed on the hub.";

    it("permission-denied while recovering ends the run with an error; Start works again", async () => {
      const t = setup();
      await t.session.start("rear");
      await t.goLive();
      const errs: (string | undefined)[] = [];
      t.session.onState((_s, e) => errs.push(e));
      const write = t.sig.store.startSession;
      t.spies.startSession.mockRejectedValue(denied);
      await t.store.endSession("s1"); // the hub deleted the session along with the source
      await flush();
      expect(t.session.state()).toBe("error");
      expect(errs.at(-1)).toBe(REMOVED);
      expect(t.streams[0].getTracks().every((tr) => tr.readyState === "ended")).toBe(true);
      await vi.advanceTimersByTimeAsync(60_000);
      expect(t.spies.startSession).toHaveBeenCalledTimes(2);
      expect(t.session.state()).toBe("error");
      t.spies.startSession.mockImplementation(write);
      await t.session.start("rear");
      expect(t.session.state()).toBe("connecting");
    });

    it("permission-denied from an ICE restart is the same terminal error", async () => {
      const t = setup();
      await t.session.start("rear");
      await t.goLive();
      t.spies.restartSession.mockRejectedValueOnce(denied);
      t.node().setConnectionState("failed");
      await flush();
      expect(t.session.state()).toBe("error");
      await vi.advanceTimersByTimeAsync(60_000);
      expect(t.spies.startSession).toHaveBeenCalledTimes(1);
    });

    it("a session watcher error: permission-denied is terminal, others retry with a new watcher", async () => {
      const t = setup();
      const watch = t.store.watchSession;
      const onErrors: ((e: unknown) => void)[] = [];
      t.store.watchSession = (cb, onError) => {
        onErrors.push(onError!);
        return watch(cb);
      };
      await t.session.start("rear");
      await t.goLive();
      onErrors.at(-1)!({ code: "unavailable", message: "backend gone" });
      expect(t.session.state()).toBe("reconnecting");
      await vi.advanceTimersByTimeAsync(2_000);
      expect(t.sig.current()?.sessionId).toBe("s2");
      expect(onErrors).toHaveLength(2); // re-subscribed
      onErrors.at(-1)!(denied);
      expect(t.session.state()).toBe("error");
    });

    it("a hub-candidate watcher error with permission-denied is terminal", async () => {
      const t = setup();
      const watch = t.store.watchCandidates;
      const onErrors: ((e: unknown) => void)[] = [];
      t.store.watchCandidates = (side, id, cb, onError) => {
        onErrors.push(onError!);
        return watch(side, id, cb);
      };
      await t.session.start("rear");
      onErrors.at(-1)!(denied);
      expect(t.session.state()).toBe("error");
    });
  });

  describe("recovery errors", () => {
    it("a rejected ICE restart keeps the run; online then starts a fresh session", async () => {
      const t = setup();
      await t.session.start("rear");
      await t.goLive();
      t.spies.restartSession.mockRejectedValueOnce(new Error("offline"));
      const errs: (string | undefined)[] = [];
      t.session.onState((_s, e) => errs.push(e));
      t.node().setConnectionState("failed");
      await flush();
      expect(t.session.state()).toBe("reconnecting");
      expect(errs).toContain("offline");
      expect(t.streams[0].getTracks().every((tr) => tr.readyState === "live")).toBe(true);
      t.win.dispatchEvent(new Event("online"));
      await flush();
      expect(t.sig.current()?.sessionId).toBe("s2");
      expect(t.session.state()).toBe("reconnecting");
      expect(t.states).not.toContain("error");
    });

    it("retries a fresh session with capped backoff (2 s, 5 s, 10 s, then 15 s) without online", async () => {
      const t = setup();
      await t.session.start("rear");
      await t.goLive();
      t.spies.restartSession.mockRejectedValueOnce(new Error("offline"));
      const write = t.sig.store.startSession;
      t.spies.startSession.mockRejectedValue(new Error("offline"));
      t.node().setConnectionState("failed");
      await flush();
      const attempts = () => t.spies.startSession.mock.calls.length;
      expect(attempts()).toBe(1);
      for (const [wait, total] of [[2_000, 2], [5_000, 3], [10_000, 4], [15_000, 5], [15_000, 6]]) {
        await vi.advanceTimersByTimeAsync(wait - 1);
        expect(attempts()).toBe(total - 1);
        await vi.advanceTimersByTimeAsync(1);
        expect(attempts()).toBe(total);
      }
      t.spies.startSession.mockImplementation(write);
      await vi.advanceTimersByTimeAsync(15_000);
      expect(t.sig.current()?.sessionId).toBe("s7");
      expect(t.session.state()).toBe("reconnecting");
      expect(t.states).not.toContain("error");
    });

    it("a getMedia rejection during a fresh session is retried, and the new stream is surfaced", async () => {
      const t = setup();
      const first = await t.session.start("rear");
      await t.goLive();
      const seen: MediaStream[] = [];
      t.session.onStream((s) => seen.push(s));
      t.streams[0].getTracks().forEach((tr) => tr.stop());
      t.getMedia.mockRejectedValueOnce(new Error("NotReadableError"));
      t.node().setConnectionState("failed");
      await vi.advanceTimersByTimeAsync(10_000);
      expect(t.session.state()).toBe("reconnecting");
      expect(t.getMedia).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(2_000);
      expect(t.getMedia).toHaveBeenCalledTimes(3);
      expect(seen).toEqual([t.streams[1]]);
      expect(t.session.stream()).toBe(t.streams[1]);
      expect(t.sig.current()?.sessionId).toBe("s2");
      // a later same-camera start returns the live stream, not the ended one
      const again = await t.session.start("rear");
      expect(again).toBe(t.streams[1]);
      expect(again).not.toBe(first);
      expect(t.getMedia).toHaveBeenCalledTimes(3);
    });

    it("a pending retry is dropped once the old peer recovers by itself", async () => {
      const t = setup();
      await t.session.start("rear");
      await t.goLive();
      t.spies.restartSession.mockRejectedValueOnce(new Error("offline"));
      t.node().setConnectionState("failed");
      await flush();
      expect(t.session.state()).toBe("reconnecting");
      t.node().setConnectionState("connected");
      await vi.advanceTimersByTimeAsync(30_000);
      expect(t.session.state()).toBe("live");
      expect(t.sig.current()?.sessionId).toBe("s1");
      expect(t.peers).toHaveLength(1);
    });

    it("a new ICE restart drops a pending retry, so only one fresh session follows", async () => {
      const t = setup();
      await t.session.start("rear");
      await t.goLive();
      t.spies.restartSession.mockRejectedValueOnce(new Error("offline"));
      t.node().setConnectionState("failed");
      await flush(); // retry armed for 2 s
      t.node().setConnectionState("connected");
      t.node().setConnectionState("failed"); // second restart arms its own 10 s fallback
      await flush();
      await vi.advanceTimersByTimeAsync(9_999);
      expect(t.spies.startSession).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(t.spies.startSession).toHaveBeenCalledTimes(2);
    });
  });

  describe("races", () => {
    it("its previous session showing up before the fresh session is written is not a takeover", async () => {
      const t = setup();
      await t.session.start("rear");
      await t.goLive();
      t.hooks.onPeer = (i) => {
        // hub answers the old session's ICE restart just as the fresh session is being set up
        if (i === 1) void t.store.setAnswer("s1", 1, { type: "answer", sdp: "late" });
      };
      t.node().setConnectionState("failed");
      await flush();
      await vi.advanceTimersByTimeAsync(10_000);
      expect(t.session.state()).not.toBe("taken-over");
      expect(t.sig.current()?.sessionId).toBe("s2");
    });

    it("a superseded session's late write after a quick camera switch is not a takeover and is cleaned up", async () => {
      const t = setup();
      const releaseA = t.holdNextStart();
      const a = t.session.start("rear");
      a.catch(() => {});
      await flush();
      await t.session.start("front"); // s2 written
      expect(t.sig.current()?.sessionId).toBe("s2");
      await releaseA(); // s1's write lands late, then its writer removes it
      await expect(a).rejects.toThrow("start superseded");
      expect(t.session.state()).not.toBe("taken-over");
      expect(t.sig.current()).toMatchObject({ sessionId: "s3", camera: "front" });
    });

    it("if removing a superseded late write fails, a retry recovers the session", async () => {
      const t = setup();
      const releaseA = t.holdNextStart();
      const a = t.session.start("rear");
      a.catch(() => {});
      await flush();
      await t.session.start("front"); // s2 written
      t.spies.endSession.mockRejectedValueOnce(new Error("offline"));
      await releaseA(); // s1 lands late and cannot be removed
      expect(t.sig.current()?.sessionId).toBe("s1");
      await vi.advanceTimersByTimeAsync(2_000);
      expect(t.sig.current()).toMatchObject({ sessionId: "s3", camera: "front" });
      expect(t.session.state()).toBe("reconnecting");
    });

    it("stop during an in-flight session write leaves no session behind", async () => {
      const t = setup();
      const release = t.holdNextStart();
      const p = t.session.start("rear");
      p.catch(() => {});
      await flush();
      await t.session.stop();
      await release();
      await expect(p).rejects.toThrow("start superseded");
      expect(t.sig.current()).toBeNull();
      expect(t.session.state()).toBe("idle");
    });
  });

  it("failed again during a pending ICE restart goes straight to a fresh session", async () => {
    const t = setup();
    await t.session.start("rear");
    await t.goLive();
    t.node().setConnectionState("failed");
    await flush();
    expect(t.sig.current()).toMatchObject({ sessionId: "s1", restart: 1 });
    t.node().setConnectionState("failed");
    await flush();
    expect(t.sig.current()).toMatchObject({ sessionId: "s2", restart: 0 });
  });

  it("drops hub candidates of an older restart and tags local ones with the new restart", async () => {
    const t = setup();
    await t.session.start("rear");
    await t.goLive();
    t.node().setConnectionState("failed");
    await flush();
    await t.answer(); // restart 1 answer
    const c = { sessionId: "s1", sdpMid: "0", sdpMLineIndex: 0 };
    await t.store.addCandidate("hub", { ...c, restart: 0, candidate: "old" });
    await t.store.addCandidate("hub", { ...c, restart: 1, candidate: "new" });
    t.node().emitCandidate("mine");
    await flush();
    expect(t.node().addedCandidates.map((x) => x?.candidate)).toEqual(["new"]);
    expect(t.sig.candidates("node").map((x) => [x.candidate, x.restart])).toEqual([["mine", 1]]);
  });
});

describe("NodeSession video quality (P27)", () => {
  it("marks video tracks as detail content, so Chrome keeps resolution and drops frame rate", async () => {
    const t = setup();
    await t.session.start("rear");
    const [video, audio] = t.streams[0].getTracks();
    expect(video.contentHint).toBe("detail");
    expect(audio.contentHint).toBe("");
  });
});

describe("NodeSession ICE servers (P27)", () => {
  it("fetches ICE servers for each new peer", async () => {
    const t = setup({ iceServers: async () => [{ urls: "turn:a" }] });
    await t.session.start("rear");
    expect(t.node().config).toEqual({ iceServers: [{ urls: "turn:a" }] });
  });

  it("refreshes ICE servers before an ICE restart's offer", async () => {
    let servers: RTCIceServer[] = [{ urls: "turn:a" }];
    const t = setup({ iceServers: async () => servers });
    await t.session.start("rear");
    await t.goLive();
    const pc = t.node();
    const setCfg = vi.spyOn(pc, "setConfiguration");
    const offer = vi.spyOn(pc, "createOffer");
    servers = [{ urls: "turn:b" }];
    pc.setConnectionState("failed");
    await flush();
    expect(pc.configs.at(-1)?.iceServers).toEqual([{ urls: "turn:b" }]);
    expect(offer).toHaveBeenCalledWith({ iceRestart: true });
    expect(setCfg.mock.invocationCallOrder[0]).toBeLessThan(offer.mock.invocationCallOrder[0]);
    expect(t.sig.current()).toMatchObject({ sessionId: "s1", restart: 1 });
  });
});

describe("NodeSession while ICE servers are being fetched (P27)", () => {
  it("stop() during the fetch creates no peer and writes no session", async () => {
    let resolve: (s: RTCIceServer[]) => void = () => {};
    const t = setup({ iceServers: () => new Promise((r) => (resolve = r)) });
    const started = t.session.start("rear").catch(() => "superseded");
    await flush();
    expect(t.peers).toHaveLength(0);
    await t.session.stop();
    resolve([{ urls: "turn:late" }]);
    expect(await started).toBe("superseded");
    await flush();
    expect(t.peers).toHaveLength(0);
    expect(t.spies.startSession).not.toHaveBeenCalled();
    expect(t.session.state()).toBe("idle");
  });
});

describe("NodeSession cant-connect (P27)", () => {
  it("failed after the hub answered, never connected -> cant-connect", async () => {
    const t = setup();
    await t.session.start("rear");
    await t.answer();
    t.node().setConnectionState("failed");
    await flush();
    expect(t.session.state()).toBe("cant-connect");
  });

  it("failed before any answer is not cant-connect", async () => {
    const t = setup();
    await t.session.start("rear");
    t.node().setConnectionState("failed");
    await flush();
    expect(t.session.state()).toBe("reconnecting");
  });

  it("cant-connect survives the recovery steps underneath", async () => {
    const t = setup();
    await t.session.start("rear");
    await t.answer();
    t.node().setConnectionState("failed"); // -> ICE restart
    await flush();
    await vi.advanceTimersByTimeAsync(10_000); // restart not connected -> fresh session
    expect(t.sig.current()).toMatchObject({ sessionId: "s2" });
    expect(t.session.state()).toBe("cant-connect");
    expect(t.states.slice(t.states.indexOf("cant-connect"))).not.toContain("reconnecting");
  });

  it("cant-connect clears on live", async () => {
    const t = setup();
    await t.session.start("rear");
    await t.answer();
    t.node().setConnectionState("failed");
    await flush();
    await vi.advanceTimersByTimeAsync(10_000);
    await t.goLive();
    expect(t.session.state()).toBe("live");
  });

  it("live, then a restart that never connects -> cant-connect", async () => {
    const t = setup();
    await t.session.start("rear");
    await t.goLive();
    t.node().setConnectionState("failed"); // restart 1
    await flush();
    expect(t.session.state()).toBe("reconnecting");
    await t.answer(); // hub answers restart 1
    t.node().setConnectionState("failed");
    await flush();
    expect(t.session.state()).toBe("cant-connect");
  });

  it("hub-not-answering replaces cant-connect", async () => {
    const t = setup();
    await t.session.start("rear");
    await t.answer();
    t.node().setConnectionState("failed");
    await flush();
    await vi.advanceTimersByTimeAsync(10_000); // fresh session s2, nobody answers
    await vi.advanceTimersByTimeAsync(15_000);
    expect(t.session.state()).toBe("hub-not-answering");
    await t.answer();
    expect(t.session.state()).not.toBe("cant-connect");
  });

  it("stop and start again clears cant-connect", async () => {
    const t = setup();
    await t.session.start("rear");
    await t.answer();
    t.node().setConnectionState("failed");
    await flush();
    await t.session.stop();
    await t.session.start("rear");
    expect(t.session.state()).toBe("connecting");
  });
});

describe("NodeSession ICE restart vs. recovery (P30)", () => {
  it("a peer that reconnects during the credential fetch is not restarted", async () => {
    let calls = 0;
    let release: (s: RTCIceServer[]) => void = () => {};
    const t = setup({
      iceServers: () => (++calls === 1 ? Promise.resolve([{ urls: "turn:a" }]) : new Promise((r) => (release = r))),
    });
    await t.session.start("rear");
    await t.goLive();
    const pc = t.node();
    const offer = vi.spyOn(pc, "createOffer");
    pc.setConnectionState("failed"); // ICE restart begins; its credential fetch is held
    await flush();
    expect(calls).toBe(2);
    pc.setConnectionState("connected"); // recovered by itself meanwhile
    release([{ urls: "turn:b" }]);
    await flush();
    expect(offer).not.toHaveBeenCalledWith({ iceRestart: true });
    expect(t.spies.restartSession).not.toHaveBeenCalled();
    expect(t.session.state()).toBe("live");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(t.session.state()).toBe("live");
    expect(t.states.slice(t.states.lastIndexOf("live"))).not.toContain("hub-not-answering");
  });
});
