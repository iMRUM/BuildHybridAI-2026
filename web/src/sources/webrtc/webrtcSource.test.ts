import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Source } from "../../rules/model";
import type { LiveSourceStatus } from "../types";
import { createFakePeerPair, FakeMediaStream, type FakeMediaTrack, type FakePeer } from "./fakePeer.test-util";
import { createFakeSignaling } from "./fakeSignaling.test-util";
import { NodeSession } from "./nodeSession";
import { DEFAULT_ICE_SERVERS, type SignalingStore } from "./signaling";
import { isWebRtcSource, WebRtcSource, webrtcFactory } from "./webrtcSource";

const flush = () => vi.advanceTimersByTimeAsync(0);
const DOC: Source = { id: "src1", name: "Kitchen phone", room: "Kitchen", kind: "webrtc", modalities: ["video", "audio"] };

function setup(opts: { canAnswer?: () => boolean; iceServers?: () => Promise<RTCIceServer[]> } = {}) {
  const sig = createFakeSignaling();
  const store: SignalingStore = { ...sig.store };
  const setAnswer = vi.spyOn(store, "setAnswer");
  const { factory, peers } = createFakePeerPair();
  let clock = 1000;
  const now = () => clock;
  const tick = (ms: number) => (clock += ms);
  const hubPeers: FakePeer[] = [];
  const make = () =>
    new WebRtcSource(DOC, {
      signaling: store,
      createPeer: (cfg) => {
        const pc = factory(cfg);
        hubPeers.push(peers[peers.length - 1]);
        return pc;
      },
      canAnswer: opts.canAnswer ?? (() => true),
      iceServers: opts.iceServers,
      now,
      createStream: (tracks) => new FakeMediaStream(tracks as unknown as FakeMediaTrack[]) as unknown as MediaStream,
    });
  const src = make();
  const statuses: LiveSourceStatus[] = [];
  src.onStatus((s) => statuses.push(s));

  let n = 0;
  const node = new NodeSession({
    signaling: store,
    uid: "u1",
    getMedia: async () => new FakeMediaStream([]) as unknown as MediaStream,
    createPeer: factory,
    newId: () => `s${++n}`,
    win: new EventTarget(),
    doc: Object.assign(new EventTarget(), { visibilityState: "visible" as DocumentVisibilityState }),
  });
  const hub = () => hubPeers[hubPeers.length - 1];
  const nodePeer = () => [...peers].reverse().find((p) => !hubPeers.includes(p))!;
  /** Hub peer gets both tracks and connects; node peer connects. */
  const connect = async () => {
    hub().emitTrack("video");
    hub().emitTrack("audio");
    hub().setConnectionState("connected");
    nodePeer().setConnectionState("connected");
    await flush();
  };
  return { sig, store, setAnswer, peers, hubPeers, hub, nodePeer, src, make, statuses, node, connect, tick };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("WebRtcSource", () => {
  it("starts idle and is recognised by the type guard", () => {
    const t = setup();
    expect(t.src.status()).toBe("idle");
    expect(isWebRtcSource(t.src)).toBe(true);
    expect(t.src.everLive()).toBe(false);
    expect(t.src.waitingSince()).toBeNull();
    expect(t.src.lastRttMs()).toBeNull();
  });

  it("answers the phone's offer and goes live with a stream of video + audio", async () => {
    const t = setup();
    const started = t.src.start();
    expect(t.src.status()).toBe("starting");
    await t.node.start("rear");
    await flush();
    const cur = t.sig.current()!;
    expect(cur.answer?.type).toBe("answer");
    expect(t.hub().remoteDescription?.sdp).toBe(cur.offer.sdp);
    expect(t.node.state()).toBe("connecting");
    await t.connect();
    const stream = await started;
    expect(t.src.status()).toBe("live");
    expect(stream.getTracks().map((x) => x.kind)).toEqual(["video", "audio"]);
    expect(t.node.state()).toBe("live");
    expect(t.src.everLive()).toBe(true);
  });

  it("trickles hub candidates and applies node candidates", async () => {
    const t = setup();
    void t.src.start();
    await t.node.start("rear");
    await flush();
    t.nodePeer().emitCandidate("cand-node-1");
    t.hub().emitCandidate("cand-hub-1");
    t.hub().emitCandidate(null);
    await flush();
    expect(t.sig.candidates("hub").map((c) => [c.candidate, c.sessionId, c.restart])).toEqual([["cand-hub-1", "s1", 0]]);
    expect(t.hub().addedCandidates.map((c) => c?.candidate)).toEqual(["cand-node-1"]);
  });

  it("buffers node candidates that arrive before the remote description", async () => {
    const t = setup();
    // Candidates already in the store when the hub subscribes, before setRemoteDescription runs.
    await t.store.startSession({ sessionId: "x1", offer: { type: "offer", sdp: "o" }, nodeUid: "u1", camera: "rear" });
    await t.store.addCandidate("node", { sessionId: "x1", restart: 0, candidate: "early", sdpMid: "0", sdpMLineIndex: 0 });
    void t.src.start();
    await flush();
    expect(t.hub().addedCandidates.map((c) => c?.candidate)).toEqual(["early"]);
    expect(t.sig.current()!.answer).not.toBeNull();
  });

  it("does not answer when canAnswer() is false, and stays starting", async () => {
    const t = setup({ canAnswer: () => false });
    void t.src.start();
    await t.node.start("rear");
    await flush();
    expect(t.setAnswer).not.toHaveBeenCalled();
    expect(t.sig.current()!.answer).toBeNull();
    expect(t.hubPeers).toHaveLength(0);
    expect(t.src.status()).toBe("starting");
  });

  it("leaves a session already answered (by an earlier hub tab) alone", async () => {
    const t = setup();
    await t.store.startSession({ sessionId: "x1", offer: { type: "offer", sdp: "o" }, nodeUid: "u1", camera: "rear" });
    await t.store.setAnswer("x1", 0, { type: "answer", sdp: "other-tab" });
    t.setAnswer.mockClear();
    void t.src.start();
    await flush();
    expect(t.setAnswer).not.toHaveBeenCalled();
    expect(t.hubPeers).toHaveLength(0);
  });

  it("an ICE restart on the same session re-answers on the same peer and keeps the same stream", async () => {
    const t = setup();
    const started = t.src.start();
    await t.node.start("rear");
    await flush();
    await t.connect();
    const stream = await started;
    const peer = t.hub();
    t.nodePeer().setConnectionState("failed"); // node ICE-restarts: restart 1, answer null
    await flush();
    expect(t.sig.current()!.restart).toBe(1);
    expect(t.sig.current()!.answer).not.toBeNull();
    expect(t.setAnswer).toHaveBeenLastCalledWith("s1", 1, expect.objectContaining({ type: "answer" }));
    expect(t.hub()).toBe(peer);
    expect(peer.remoteDescription?.sdp).toBe(t.sig.current()!.offer.sdp);
    t.nodePeer().setConnectionState("connected");
    await flush();
    expect(t.src.status()).toBe("live");
    expect(await t.src.start()).toBe(stream);
    expect(t.node.state()).toBe("live");
  });

  it("a new sessionId while live closes the peer and goes ended; the next start answers it", async () => {
    const t = setup();
    const started = t.src.start();
    await t.node.start("rear");
    await flush();
    await t.connect();
    const stream = await started;
    const old = t.hub();
    await t.node.start("front"); // camera switch = fresh session s2
    await flush();
    expect(t.src.status()).toBe("ended");
    expect(t.src.waitingSince()).toBe(1000); // stamped when it left live
    expect(old.closed).toBe(true);
    expect(stream.getTracks().every((x) => x.readyState === "ended")).toBe(true);
    expect(t.sig.current()!.answer).toBeNull(); // ended: not watching until restarted

    t.tick(5000);
    const again = t.src.start();
    expect(t.src.waitingSince()).toBe(1000); // not restamped by the restart
    await flush();
    expect(t.sig.current()!.sessionId).toBe("s2");
    expect(t.sig.current()!.answer).not.toBeNull();
    expect(t.hub()).not.toBe(old);
    await t.connect();
    await again;
    expect(t.src.status()).toBe("live");
    expect(t.src.waitingSince()).toBeNull();
  });

  it("goes ended after the peer stays disconnected for 10 s", async () => {
    const t = setup();
    const started = t.src.start();
    await t.node.start("rear");
    await flush();
    await t.connect();
    await started;
    t.hub().setConnectionState("disconnected");
    await vi.advanceTimersByTimeAsync(9_999);
    expect(t.src.status()).toBe("live");
    await vi.advanceTimersByTimeAsync(1);
    expect(t.src.status()).toBe("ended");
    expect(t.hub().closed).toBe(true);
  });

  it("a disconnect that recovers within 10 s keeps the source live", async () => {
    const t = setup();
    const started = t.src.start();
    await t.node.start("rear");
    await flush();
    await t.connect();
    await started;
    t.hub().setConnectionState("disconnected");
    await vi.advanceTimersByTimeAsync(5_000);
    t.hub().setConnectionState("connected");
    await vi.advanceTimersByTimeAsync(10_000);
    expect(t.src.status()).toBe("live");
  });

  it("goes ended when the peer fails", async () => {
    const t = setup();
    const started = t.src.start();
    await t.node.start("rear");
    await flush();
    await t.connect();
    await started;
    t.hub().setConnectionState("failed");
    expect(t.src.status()).toBe("ended");
    expect(t.hub().closed).toBe(true);
  });

  it("tracks alone do not go live: it waits for the peer to be connected", async () => {
    const t = setup();
    const started = t.src.start();
    await t.node.start("rear");
    await flush();
    t.hub().emitTrack("video");
    t.hub().emitTrack("audio");
    t.hub().setConnectionState("connecting");
    await vi.advanceTimersByTimeAsync(5_000);
    expect(t.src.status()).toBe("starting");
    t.hub().setConnectionState("connected");
    const stream = await started;
    expect(t.src.status()).toBe("live");
    expect(stream.getTracks().map((x) => x.kind)).toEqual(["video", "audio"]);
  });

  it("connected before the tracks arrive goes live once they do", async () => {
    const t = setup();
    const started = t.src.start();
    await t.node.start("rear");
    await flush();
    t.hub().setConnectionState("connected");
    await flush();
    expect(t.src.status()).toBe("starting");
    t.hub().emitTrack("video");
    t.hub().emitTrack("audio");
    await started;
    expect(t.src.status()).toBe("live");
  });

  it("goes live with video only after 2 s when no audio track arrives", async () => {
    const t = setup();
    const started = t.src.start();
    await t.node.start("rear");
    await flush();
    t.hub().setConnectionState("connected");
    t.hub().emitTrack("video");
    await vi.advanceTimersByTimeAsync(1_999);
    expect(t.src.status()).toBe("starting");
    await vi.advanceTimersByTimeAsync(1);
    const stream = await started;
    expect(t.src.status()).toBe("live");
    expect(stream.getTracks().map((x) => x.kind)).toEqual(["video"]);
  });

  it("an audio track alone does not go live", async () => {
    const t = setup();
    void t.src.start();
    await t.node.start("rear");
    await flush();
    t.hub().emitTrack("audio");
    t.hub().setConnectionState("connected");
    await vi.advanceTimersByTimeAsync(5_000);
    expect(t.src.status()).toBe("starting");
  });

  it("ping() returns the round-trip time over the cmd channel and records it", async () => {
    const t = setup();
    const started = t.src.start();
    await t.node.start("rear");
    await flush();
    await t.connect();
    await started;
    const rtt = await t.src.ping();
    expect(rtt).toBe(0); // fake clock does not move during a synchronous fake round trip
    expect(t.src.lastRttMs()).toBe(0);
    expect(t.node.lastPingAt()).not.toBeNull();
    await expect(t.src.send({ type: "play-sound" })).resolves.toMatchObject({ type: "error", reason: "unknown command" });
  });

  it("ping() before the phone is connected rejects", async () => {
    const t = setup();
    await expect(t.src.ping()).rejects.toThrow("phone not connected");
    await expect(t.src.send({ type: "ping" })).rejects.toThrow("phone not connected");
    void t.src.start();
    await expect(t.src.ping()).rejects.toThrow("phone not connected");
  });

  it("a rejected setAnswer (offline) is swallowed and the next offer is answered", async () => {
    const t = setup();
    t.setAnswer.mockRejectedValueOnce(new Error("offline"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    void t.src.start();
    await t.node.start("rear");
    await flush();
    expect(warn).toHaveBeenCalledWith("webrtc: answering failed", expect.objectContaining({ message: "offline" }));
    warn.mockRestore();
    expect(t.sig.current()!.answer).toBeNull();
    expect(t.src.status()).toBe("starting");
    // The node gives up on the session (fresh session after its fallback): the hub answers that one.
    await t.store.startSession({ sessionId: "x9", offer: { type: "offer", sdp: "o9" }, nodeUid: "u1", camera: "rear" });
    await flush();
    expect(t.sig.current()!.answer).not.toBeNull();
    expect(t.hub().remoteDescription?.sdp).toBe("o9");
  });

  it("losing the answer race (another tab answered first) drops the peer before going live", async () => {
    const t = setup();
    const write = t.sig.store.setAnswer;
    t.setAnswer.mockImplementationOnce(async (sessionId, restart, answer) => {
      await write(sessionId, restart, { type: "answer", sdp: "other-tab" });
      return write(sessionId, restart, answer);
    });
    void t.src.start();
    await t.node.start("rear");
    await flush();
    expect(t.sig.current()!.answer).toEqual({ type: "answer", sdp: "other-tab" });
    expect(t.hubPeers).toHaveLength(1);
    expect(t.hub().closed).toBe(true);
    expect(t.src.status()).toBe("starting");
  });

  it("a new session before going live replaces the waiting peer without ending", async () => {
    const t = setup();
    const started = t.src.start();
    await t.node.start("rear");
    await flush();
    const first = t.hub();
    await t.node.start("front");
    await flush();
    expect(first.closed).toBe(true);
    expect(t.hub()).not.toBe(first);
    expect(t.sig.current()!.answer).not.toBeNull();
    expect(t.src.status()).toBe("starting");
    await t.connect();
    await started;
    expect(t.src.status()).toBe("live");
  });

  it("stop() unsubscribes and closes the peer: later sessions are not answered", async () => {
    const t = setup();
    const started = t.src.start();
    started.catch(() => {});
    await t.node.start("rear");
    await flush();
    const peer = t.hub();
    t.src.stop();
    expect(peer.closed).toBe(true);
    expect(t.src.status()).toBe("idle");
    t.setAnswer.mockClear();
    await t.store.startSession({ sessionId: "x2", offer: { type: "offer", sdp: "o2" }, nodeUid: "u1", camera: "rear" });
    await t.store.addCandidate("node", { sessionId: "s1", restart: 0, candidate: "late", sdpMid: "0", sdpMLineIndex: 0 });
    await flush();
    expect(t.setAnswer).not.toHaveBeenCalled();
    expect(t.hubPeers).toHaveLength(1);
    expect(peer.addedCandidates).toEqual([]);
  });

  it("a reloaded hub does not answer an ICE-restart offer with a new peer; it answers the fresh session", async () => {
    const t = setup();
    const started = t.src.start();
    await t.node.start("rear");
    await flush();
    await t.connect();
    await started;
    t.src.stop(); // hub tab closes
    t.nodePeer().setConnectionState("failed"); // node ICE-restarts: s1, restart 1
    await flush();
    expect(t.sig.current()).toMatchObject({ sessionId: "s1", restart: 1, answer: null });

    const reloaded = t.make();
    const live = reloaded.start();
    await flush();
    expect(t.sig.current()!.answer).toBeNull();
    expect(t.hubPeers).toHaveLength(1);
    expect(t.setAnswer).not.toHaveBeenCalledWith("s1", 1, expect.anything());

    await vi.advanceTimersByTimeAsync(10_000); // node fallback: fresh session s2
    expect(t.sig.current()).toMatchObject({ sessionId: "s2", restart: 0 });
    expect(t.sig.current()!.answer).not.toBeNull();
    expect(t.hubPeers).toHaveLength(2);
    await t.connect();
    await live;
    expect(reloaded.status()).toBe("live");
    await expect(reloaded.ping()).resolves.toBe(0);
    expect(t.node.lastPingAt()).not.toBeNull();
  });

  it("after failed -> ended -> start(), the hub waits for the fresh session instead of answering the restart", async () => {
    const t = setup();
    const started = t.src.start();
    await t.node.start("rear");
    await flush();
    await t.connect();
    await started;
    t.hub().setConnectionState("failed");
    expect(t.src.status()).toBe("ended");
    t.nodePeer().setConnectionState("failed"); // node ICE-restarts: s1, restart 1
    await flush();
    const again = t.src.start();
    await flush();
    expect(t.sig.current()).toMatchObject({ sessionId: "s1", restart: 1, answer: null });
    expect(t.hubPeers).toHaveLength(1);

    await vi.advanceTimersByTimeAsync(10_000);
    expect(t.sig.current()).toMatchObject({ sessionId: "s2", restart: 0 });
    expect(t.sig.current()!.answer).not.toBeNull();
    await t.connect();
    await again;
    expect(t.src.status()).toBe("live");
    await expect(t.src.ping()).resolves.toBe(0);
  });

  it("the phone stopping (session doc deleted) ends a live source at once", async () => {
    const t = setup();
    const started = t.src.start();
    await t.node.start("rear");
    await flush();
    await t.connect();
    await started;
    const peer = t.hub();
    await t.node.stop();
    expect(t.sig.current()).toBeNull();
    expect(t.src.status()).toBe("ended");
    expect(peer.closed).toBe(true);
  });

  it("a peer that dies in the same tick the stream is delivered ends the source right after it goes live", async () => {
    const t = setup();
    const started = t.src.start();
    await t.node.start("rear");
    await flush();
    t.hub().emitTrack("video");
    t.hub().emitTrack("audio");
    t.hub().setConnectionState("connected"); // stream delivered; the base marks it live on the next microtask
    t.hub().setConnectionState("failed");
    expect(t.src.status()).toBe("starting");
    expect(t.hub().closed).toBe(true);
    await started;
    await flush();
    expect(t.src.status()).toBe("ended");
    expect(t.statuses.slice(-3)).toEqual(["starting", "live", "ended"]);
  });

  it("watcher errors are logged and the source keeps waiting", async () => {
    const t = setup();
    const watch = t.store.watchSession;
    let onError: ((e: unknown) => void) | undefined;
    t.store.watchSession = (cb, e) => {
      onError = e;
      return watch(cb);
    };
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    void t.src.start();
    onError!({ code: "permission-denied" });
    expect(warn).toHaveBeenCalledWith("webrtc: watching the session failed", { code: "permission-denied" });
    warn.mockRestore();
    expect(t.src.status()).toBe("starting");
  });

  it("a failed candidate write is logged at debug level, not thrown", async () => {
    const t = setup();
    const debug = vi.spyOn(console, "debug").mockImplementation(() => {});
    vi.spyOn(t.store, "addCandidate").mockRejectedValue(new Error("offline"));
    void t.src.start();
    await t.node.start("rear");
    await flush();
    t.hub().emitCandidate("cand-hub-1");
    await flush();
    expect(debug).toHaveBeenCalledWith("webrtc: sending a hub candidate failed", expect.objectContaining({ message: "offline" }));
    debug.mockRestore();
  });

  it("webrtcFactory builds a WebRtcSource with per-doc deps", () => {
    const t = setup();
    const deps = vi.fn(() => ({ signaling: t.store, createPeer: () => ({}) as RTCPeerConnection, canAnswer: () => true }));
    const s = webrtcFactory(deps)(DOC, undefined);
    expect(isWebRtcSource(s)).toBe(true);
    expect(deps).toHaveBeenCalledWith(DOC);
  });
});

describe("WebRtcSource ICE servers (P27)", () => {
  it("uses fetched ICE servers for a new peer", async () => {
    const t = setup({ iceServers: async () => [{ urls: "turn:h" }] });
    void t.src.start();
    await t.node.start("rear");
    await flush();
    expect(t.hub().config).toEqual({ iceServers: [{ urls: "turn:h" }] });
  });

  it("refreshes ICE servers before answering an ICE restart", async () => {
    let servers: RTCIceServer[] = [{ urls: "turn:h" }];
    const t = setup({ iceServers: async () => servers });
    const started = t.src.start();
    await t.node.start("rear");
    await flush();
    await t.connect();
    await started;
    const peer = t.hub();
    const setCfg = vi.spyOn(peer, "setConfiguration");
    const setRemote = vi.spyOn(peer, "setRemoteDescription");
    servers = [{ urls: "turn:h2" }];
    t.nodePeer().setConnectionState("failed"); // node ICE-restarts: restart 1
    await flush();
    expect(t.setAnswer).toHaveBeenLastCalledWith("s1", 1, expect.objectContaining({ type: "answer" }));
    expect(peer.configs.at(-1)?.iceServers).toEqual([{ urls: "turn:h2" }]);
    expect(setCfg.mock.invocationCallOrder[0]).toBeLessThan(setRemote.mock.invocationCallOrder[0]);
  });

  it("a session replaced while ICE servers are fetched gets one peer, for the new session", async () => {
    const pending: ((s: RTCIceServer[]) => void)[] = [];
    const t = setup({ iceServers: () => new Promise((r) => pending.push(r)) });
    void t.src.start();
    const node2 = new NodeSession({
      signaling: t.store,
      uid: "u1",
      getMedia: async () => new FakeMediaStream([]) as unknown as MediaStream,
      createPeer: createFakePeerPair().factory,
      newId: () => "s9",
      iceServers: async () => [],
      win: new EventTarget(),
      doc: Object.assign(new EventTarget(), { visibilityState: "visible" as DocumentVisibilityState }),
    });
    await t.node.start("rear"); // s1
    await flush();
    expect(pending).toHaveLength(1);
    await node2.start("rear"); // replaces it with s9
    await flush();
    pending.forEach((r) => r([{ urls: "turn:h" }]));
    await flush();
    pending.slice(1).forEach((r) => r([{ urls: "turn:h" }]));
    await flush();
    expect(t.hubPeers).toHaveLength(1);
    expect(t.setAnswer).toHaveBeenCalledTimes(1);
    expect(t.setAnswer).toHaveBeenCalledWith("s9", 0, expect.anything());
  });
});

describe("WebRtcSource while ICE servers are being fetched (P27)", () => {
  it("stop() during the fetch creates no peer", async () => {
    const pending: ((s: RTCIceServer[]) => void)[] = [];
    const t = setup({ iceServers: () => new Promise((r) => pending.push(r)) });
    void t.src.start();
    await t.node.start("rear");
    await flush();
    expect(pending).toHaveLength(1);
    await t.src.stop();
    pending[0]([{ urls: "turn:late" }]);
    await flush();
    expect(t.hubPeers).toHaveLength(0);
    expect(t.setAnswer).not.toHaveBeenCalled();
  });

  it("a session answered by another tab during the fetch gets no peer here", async () => {
    const pending: ((s: RTCIceServer[]) => void)[] = [];
    const t = setup({ iceServers: () => new Promise((r) => pending.push(r)) });
    void t.src.start();
    await t.node.start("rear");
    await flush();
    const cur = t.sig.current()!;
    await t.sig.store.setAnswer(cur.sessionId, 0, { type: "answer", sdp: "other-tab" }); // unspied: another tab
    await flush();
    pending[0]([{ urls: "turn:late" }]);
    await flush();
    expect(t.hubPeers).toHaveLength(0);
    expect(t.setAnswer).not.toHaveBeenCalled();
  });
});

describe("WebRtcSource with a failing ICE server fetch (P30)", () => {
  it("answers a new session with public STUN when iceServers rejects", async () => {
    const t = setup({ iceServers: () => Promise.reject(new Error("offline")) });
    void t.src.start();
    await t.node.start("rear");
    await flush();
    expect(t.hub().config).toEqual({ iceServers: DEFAULT_ICE_SERVERS });
    expect(t.setAnswer).toHaveBeenCalledWith("s1", 0, expect.objectContaining({ type: "answer" }));
  });

  it("answers an ICE restart when the refresh rejects", async () => {
    let calls = 0;
    const t = setup({
      iceServers: () => (++calls === 1 ? Promise.resolve([{ urls: "turn:h" }]) : Promise.reject(new Error("offline"))),
    });
    const started = t.src.start();
    await t.node.start("rear");
    await flush();
    await t.connect();
    await started;
    t.nodePeer().setConnectionState("failed"); // node ICE-restarts: restart 1
    await flush();
    expect(calls).toBeGreaterThanOrEqual(2);
    expect(t.setAnswer).toHaveBeenLastCalledWith("s1", 1, expect.objectContaining({ type: "answer" }));
  });
});
