// Phone side of the P11 WebRTC link: the offerer, which owns connection recovery.
// Recovery ladder: `disconnected` for 3 s or `failed` -> ICE restart (same session, restart + 1);
// not `connected` 10 s after that -> fresh session (new sessionId, same tracks if still live).
// A fresh session also follows window `online` or the page becoming visible (both only while not
// `live`: a working connection is never torn down) and the session doc disappearing.
// An error while recovering never ends the run: a fresh session is retried with capped backoff
// (online / visible skip the wait). Another phone's sessionId in the doc ends recovery (taken-over).
// No answer 15 s after an offer -> "hub-not-answering", then a fresh session every 30 s until one is
// answered (the hub tab may have been closed and reopened). permission-denied from signaling while
// recovering means the source was deleted on the hub: the run ends in "error" (Start may retry).
import { CommandChannel, PING_HANDLER, type Handler } from "./commands";
import { defaultIceServers, type IceServersFn } from "./iceServers";
import type { Camera, Cand, SessionDoc, SignalingStore } from "./signaling";

// "cant-connect" (P27): the hub answered but no ICE path worked; a label over the running recovery.
export type NodeState =
  | "idle"
  | "connecting"
  | "live"
  | "reconnecting"
  | "cant-connect"
  | "hub-not-answering"
  | "taken-over"
  | "error";
export type NodeDeps = {
  signaling: SignalingStore;
  uid: string;
  getMedia(camera: Camera): Promise<MediaStream>;
  createPeer(cfg: RTCConfiguration): RTCPeerConnection;
  newId(): string;
  win?: Pick<Window, "addEventListener" | "removeEventListener">;
  doc?: Pick<Document, "addEventListener" | "removeEventListener" | "visibilityState">;
  /** ICE servers for each new peer and each ICE restart (P27); defaults to the override or public STUN. */
  iceServers?: IceServersFn;
  /** Extra command handlers on the cmd channel, merged over the built-in ping. */
  handlers?: Record<string, Handler>;
};

const ICE_RESTART_AFTER_DISCONNECTED_MS = 3_000;
const FRESH_SESSION_AFTER_RESTART_MS = 10_000;
const HUB_NOT_ANSWERING_MS = 15_000;
/** While hub-not-answering: a fresh session this often. */
const HUB_NOT_ANSWERING_RETRY_MS = 30_000;
/** Waits before retrying a fresh session after a recovery error; the last one repeats. */
const RETRY_BACKOFF_MS = [2_000, 5_000, 10_000, 15_000];
const REMOVED_MESSAGE = "This camera was removed on the hub.";

const isPermissionDenied = (err: unknown) =>
  typeof err === "object" && err !== null && (err as { code?: unknown }).code === "permission-denied";

type Timer = ReturnType<typeof setTimeout> | null;
type TimerName = "disconnectTimer" | "fallbackTimer" | "answerTimer" | "retryTimer";

/** Everything tied to one RTCPeerConnection; dropped as a whole on a fresh session. */
type Peer = {
  pc: RTCPeerConnection;
  cmd: CommandChannel;
  off: (() => void)[];
  /** Local candidates held while an offer write is in flight (startSession deletes old candidates). */
  heldLocal: Cand[] | null;
  /** Hub candidates waiting for the answer of their restart. */
  heldHub: Cand[];
  /** Restart number whose answer has been applied; -1 = none yet. */
  appliedRestart: number;
};

class Superseded extends Error {
  constructor() {
    super("start superseded");
  }
}

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

export class NodeSession {
  private readonly deps: NodeDeps;
  private st: NodeState = "idle";
  private readonly stateCbs = new Set<(s: NodeState, err?: string) => void>();
  private readonly pingCbs = new Set<() => void>();
  private readonly streamCbs = new Set<(s: MediaStream) => void>();
  private pingAt: number | null = null;

  /** Bumped by every start, fresh session, stop and takeover; async work checks it to bail out. */
  private gen = 0;
  private running = false;
  private camera: Camera | null = null;
  /** The pending start() promise, shared by repeated same-camera calls; null once settled. */
  private startPromise: Promise<MediaStream> | null = null;
  private media: MediaStream | null = null;
  private peer: Peer | null = null;
  private sessionId: string | null = null;
  private restart = 0;
  /** Every sessionId this node has written or is writing: never mistaken for a takeover. */
  private readonly ownIds = new Set<string>();
  /** startSession writes in flight (a null doc meanwhile is not meaningful). */
  private pendingWrites = 0;
  /** False until the first session of this run is written (before that, the doc is someone else's leftovers). */
  private written = false;
  /** True while start() is setting up; recovery triggers are ignored meanwhile. */
  private starting = false;
  /** Label to return to when an answer arrives after hub-not-answering. */
  private waitingLabel: NodeState = "connecting";
  private retries = 0;
  /** The current attempt (fresh session or ICE restart) reached `connected`. */
  private attemptConnected = false;
  /** An answered attempt failed without connecting: show cant-connect over recovery until live. */
  private cantConnect = false;
  private offRun: (() => void)[] = [];
  /** The session doc watcher; null once it failed (re-subscribed by the next fresh session). */
  private offWatch: (() => void) | null = null;
  private disconnectTimer: Timer = null;
  private fallbackTimer: Timer = null;
  private answerTimer: Timer = null;
  private retryTimer: Timer = null;

  constructor(deps: NodeDeps) {
    this.deps = deps;
  }

  state(): NodeState {
    return this.st;
  }

  onState(cb: (s: NodeState, err?: string) => void): () => void {
    this.stateCbs.add(cb);
    return () => void this.stateCbs.delete(cb);
  }

  lastPingAt(): number | null {
    return this.pingAt;
  }

  onPing(cb: () => void): () => void {
    this.pingCbs.add(cb);
    return () => void this.pingCbs.delete(cb);
  }

  /** The current local stream (re-opened during recovery if its tracks ended). */
  stream(): MediaStream | null {
    return this.media;
  }

  /** Fires whenever the local stream changes. */
  onStream(cb: (s: MediaStream) => void): () => void {
    this.streamCbs.add(cb);
    return () => void this.streamCbs.delete(cb);
  }

  start(camera: Camera): Promise<MediaStream> {
    if (this.camera === camera) {
      if (this.startPromise) return this.startPromise;
      if (this.running && this.media) return Promise.resolve(this.media);
    }
    const p = this.run(camera);
    this.startPromise = p;
    const settled = () => {
      if (this.startPromise === p) this.startPromise = null;
    };
    p.then(settled, settled);
    return p;
  }

  async stop(): Promise<void> {
    const id = this.sessionId;
    const wasRunning = this.running;
    this.endRun();
    this.stopTracks();
    this.cantConnect = false;
    this.setState("idle");
    if (wasRunning && id) await this.deps.signaling.endSession(id).catch(() => {});
  }

  // --- run lifecycle ---

  private async run(camera: Camera): Promise<MediaStream> {
    const gen = ++this.gen;
    if (this.camera !== camera) this.stopTracks();
    this.camera = camera;
    this.dropPeer();
    this.clearTimers();
    if (!this.running) this.beginRun();
    this.cantConnect = false;
    this.waitingLabel = "connecting";
    this.setState("connecting");
    this.starting = true;
    try {
      const stream = this.media ?? (await this.openMedia(gen, camera));
      await this.openSession(gen, stream);
      return stream;
    } catch (err) {
      if (err instanceof Superseded || gen !== this.gen) throw err instanceof Superseded ? err : new Superseded();
      this.fail(err);
      throw err;
    } finally {
      if (gen === this.gen) this.starting = false;
    }
  }

  private beginRun(): void {
    this.running = true;
    this.written = false;
    this.retries = 0;
    const { signaling, win, doc } = this.deps;
    const w = win ?? (typeof window !== "undefined" ? window : undefined);
    const d = doc ?? (typeof document !== "undefined" ? document : undefined);
    const onOnline = () => this.recover();
    const onVisible = () => {
      if (d?.visibilityState === "visible") this.recover();
    };
    w?.addEventListener("online", onOnline);
    d?.addEventListener("visibilitychange", onVisible);
    this.watchDoc(signaling);
    this.offRun = [
      () => {
        this.offWatch?.();
        this.offWatch = null;
      },
      () => w?.removeEventListener("online", onOnline),
      () => d?.removeEventListener("visibilitychange", onVisible),
    ];
  }

  private watchDoc(signaling: SignalingStore): void {
    const off = signaling.watchSession(
      (s) => this.onSessionDoc(s),
      (err) => {
        if (this.offWatch !== off) return; // an old run's watcher
        this.offWatch = null;
        off();
        this.scheduleRetry(err);
      },
    );
    this.offWatch = off;
  }

  /** Drops everything except the media stream and the state label. */
  private endRun(): void {
    this.gen++;
    this.running = false;
    this.starting = false;
    this.startPromise = null;
    this.offRun.forEach((f) => f());
    this.offRun = [];
    this.clearTimers();
    this.dropPeer();
    this.sessionId = null;
  }

  /** Only for errors during start(): the run ends and start() rejects. */
  private fail(err: unknown): void {
    this.endRun();
    this.stopTracks();
    this.setState("error", message(err));
  }

  private removed(): void {
    this.endRun();
    this.stopTracks();
    this.setState("error", REMOVED_MESSAGE);
  }

  private takenOver(): void {
    this.endRun();
    this.stopTracks();
    this.setState("taken-over");
  }

  /** Online / visible-again: a fresh session now (skipping any backoff) unless live or starting. */
  private recover(): void {
    if (!this.running || this.starting || !this.written || this.st === "live") return;
    void this.freshSession();
  }

  /** A recovery step failed: keep the run, retry a fresh session after a capped backoff. */
  private scheduleRetry(err: unknown): void {
    if (!this.running) return;
    if (isPermissionDenied(err)) return this.removed();
    this.clearTimers();
    const delay = RETRY_BACKOFF_MS[Math.min(this.retries++, RETRY_BACKOFF_MS.length - 1)];
    this.waitingLabel = this.recoveringLabel();
    this.setState(this.waitingLabel, message(err));
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      void this.freshSession();
    }, delay);
  }

  /** `waiting`: a periodic retry while hub-not-answering, which keeps that state. */
  private async freshSession(waiting = false): Promise<void> {
    if (!this.running) return;
    const gen = ++this.gen;
    this.dropPeer();
    this.clearTimers();
    if (!waiting) {
      this.waitingLabel = this.recoveringLabel();
      this.setState(this.waitingLabel);
    }
    try {
      const live = this.media?.getTracks().every((t) => t.readyState === "live") ?? false;
      if (!live) this.stopTracks();
      const stream = live && this.media ? this.media : await this.openMedia(gen, this.camera!);
      await this.openSession(gen, stream);
      if (!this.offWatch) this.watchDoc(this.deps.signaling);
    } catch (err) {
      if (!(err instanceof Superseded) && gen === this.gen) this.scheduleRetry(err);
    }
  }

  private async openMedia(gen: number, camera: Camera): Promise<MediaStream> {
    const stream = await this.deps.getMedia(camera);
    if (gen !== this.gen) {
      stream.getTracks().forEach((t) => t.stop());
      throw new Superseded();
    }
    this.media = stream;
    for (const cb of [...this.streamCbs]) cb(stream);
    return stream;
  }

  /** New peer + offer + startSession for the current stream. */
  private async openSession(gen: number, stream: MediaStream): Promise<void> {
    const { signaling, createPeer, newId, uid } = this.deps;
    const iceServers = await this.iceServers();
    if (gen !== this.gen) throw new Superseded();
    const sessionId = newId();
    this.sessionId = sessionId;
    this.ownIds.add(sessionId);
    this.restart = 0;
    this.attemptConnected = false;
    this.pendingWrites++;
    let wrote = false;
    try {
      const peer = this.newPeer(createPeer({ iceServers }), stream, sessionId);
      this.peer = peer;
      const offer = await peer.pc.createOffer();
      await peer.pc.setLocalDescription(offer);
      if (gen !== this.gen) throw new Superseded();
      this.armAnswerTimer();
      await signaling.startSession({ sessionId, offer: { type: "offer", sdp: offer.sdp ?? "" }, nodeUid: uid, camera: this.camera! });
      wrote = true;
      if (gen !== this.gen) throw new Superseded();
      this.written = true;
      this.releaseLocal(peer);
      peer.off.push(
        signaling.watchCandidates(
          "hub",
          sessionId,
          (c) => this.onHubCandidate(peer, c),
          (err) => {
            if (this.peer === peer) this.scheduleRetry(err);
          },
        ),
      );
    } finally {
      this.pendingWrites--;
      // Superseded (stop, camera switch, newer session) after the write landed: remove it if it is
      // still current, so no orphan session is left for the hub. A no-op if a newer one replaced it.
      // If that removal fails (offline), the stale doc would stall the hub: retry unless live.
      if (wrote && gen !== this.gen) {
        void signaling.endSession(sessionId).catch((err) => {
          if (this.running && this.st !== "live" && !this.starting) this.scheduleRetry(err);
        });
      }
    }
  }

  private newPeer(pc: RTCPeerConnection, stream: MediaStream, sessionId: string): Peer {
    for (const track of stream.getTracks()) {
      // "detail": under bandwidth pressure Chrome keeps resolution and drops frame rate (P27).
      if (track.kind === "video") track.contentHint = "detail";
      pc.addTrack(track, stream);
    }
    const cmd = new CommandChannel(pc.createDataChannel("cmd", { ordered: true }), {
      handlers: { ...PING_HANDLER, ...this.deps.handlers },
    });
    const peer: Peer = { pc, cmd, off: [], heldLocal: [], heldHub: [], appliedRestart: -1 };
    const onIce = (e: RTCPeerConnectionIceEvent) => {
      if (!e.candidate) return; // null = end of candidates
      this.sendLocal(peer, {
        sessionId,
        restart: this.restart,
        candidate: e.candidate.candidate,
        sdpMid: e.candidate.sdpMid,
        sdpMLineIndex: e.candidate.sdpMLineIndex,
      });
    };
    const onConn = () => {
      if (this.peer === peer) this.onConnectionState(pc.connectionState);
    };
    pc.addEventListener("icecandidate", onIce);
    pc.addEventListener("connectionstatechange", onConn);
    peer.off.push(
      () => pc.removeEventListener("icecandidate", onIce),
      () => pc.removeEventListener("connectionstatechange", onConn),
      cmd.onCommand((c) => {
        if (c.type !== "ping" || this.peer !== peer) return;
        this.pingAt = Date.now();
        for (const cb of [...this.pingCbs]) cb();
      }),
    );
    return peer;
  }

  private dropPeer(): void {
    const peer = this.peer;
    if (!peer) return;
    this.peer = null;
    peer.off.forEach((f) => f());
    peer.cmd.close();
    peer.pc.close();
  }

  // --- candidates ---

  private sendLocal(peer: Peer, c: Cand): void {
    if (peer.heldLocal) peer.heldLocal.push(c);
    else {
      void this.deps.signaling
        .addCandidate("node", c)
        .catch((err) => console.debug("webrtc: sending a phone candidate failed", err));
    }
  }

  private releaseLocal(peer: Peer): void {
    const held = peer.heldLocal ?? [];
    peer.heldLocal = null;
    held.forEach((c) => this.sendLocal(peer, c));
  }

  private onHubCandidate(peer: Peer, c: Cand): void {
    if (this.peer !== peer || c.restart < this.restart) return;
    if (c.restart === peer.appliedRestart) this.applyHubCandidate(peer, c);
    else peer.heldHub.push(c);
  }

  private applyHubCandidate(peer: Peer, c: Cand): void {
    peer.pc
      .addIceCandidate({ candidate: c.candidate, sdpMid: c.sdpMid, sdpMLineIndex: c.sdpMLineIndex })
      .catch((err) => console.debug("webrtc: applying a hub candidate failed", err));
  }

  // --- session doc ---

  private onSessionDoc(doc: SessionDoc | null): void {
    if (!this.running) return;
    if (doc === null) {
      if (this.pendingWrites === 0 && this.written && !this.starting) void this.freshSession();
      return;
    }
    if (doc.sessionId === this.sessionId) {
      if (doc.answer && doc.restart === this.restart) void this.applyAnswer(doc.answer, doc.restart);
      return;
    }
    if (this.ownIds.has(doc.sessionId)) return; // an earlier session of ours; its writer cleans it up
    if (this.written) this.takenOver();
  }

  private async applyAnswer(answer: { type: "offer" | "answer"; sdp: string }, restart: number): Promise<void> {
    const peer = this.peer;
    if (!peer || peer.appliedRestart >= restart) return;
    peer.appliedRestart = restart; // claim it so a repeat emission does not apply it twice
    try {
      await peer.pc.setRemoteDescription({ type: "answer", sdp: answer.sdp });
    } catch (err) {
      if (this.peer === peer) this.scheduleRetry(err);
      return;
    }
    if (this.peer !== peer || this.restart !== restart) return;
    this.clear("answerTimer");
    if (this.st === "hub-not-answering") this.setState(this.waitingLabel);
    const ready = peer.heldHub.filter((c) => c.restart === restart);
    peer.heldHub = peer.heldHub.filter((c) => c.restart > restart);
    ready.forEach((c) => this.applyHubCandidate(peer, c));
  }

  // --- connection state / ICE restart ---

  private onConnectionState(s: RTCPeerConnectionState): void {
    if (s === "connected") {
      this.clear("disconnectTimer");
      this.clear("fallbackTimer");
      this.clear("answerTimer"); // a pending ICE restart's answer is no longer needed to be live
      this.clear("retryTimer"); // the old peer recovered by itself: no fresh session needed
      this.retries = 0;
      this.attemptConnected = true;
      this.cantConnect = false;
      this.setState("live");
    } else if (s === "disconnected") {
      if (this.disconnectTimer || this.fallbackTimer) return;
      this.disconnectTimer = setTimeout(() => {
        this.disconnectTimer = null;
        void this.iceRestart();
      }, ICE_RESTART_AFTER_DISCONNECTED_MS);
    } else if (s === "failed") {
      this.clear("disconnectTimer");
      const peer = this.peer;
      if (peer && peer.appliedRestart === this.restart && !this.attemptConnected) this.cantConnect = true;
      // failed again while a restart is pending: skip straight to a fresh session
      if (this.fallbackTimer) void this.freshSession();
      else void this.iceRestart();
    }
  }

  private async iceRestart(): Promise<void> {
    const peer = this.peer;
    const sessionId = this.sessionId;
    if (!peer || !sessionId || this.starting) return;
    const gen = this.gen;
    const restart = this.restart + 1;
    this.clear("retryTimer"); // this restart's own fallback takes over
    this.waitingLabel = this.recoveringLabel();
    this.setState(this.waitingLabel);
    this.fallbackTimer = setTimeout(() => {
      this.fallbackTimer = null;
      void this.freshSession();
    }, FRESH_SESSION_AFTER_RESTART_MS);
    try {
      // Fresh credentials: the peer's may have expired since it was created.
      const iceServers = await this.iceServers();
      if (gen !== this.gen || this.peer !== peer) return;
      // Connected again during the fetch: onConnectionState already cleared the fallback, nothing to restart.
      if (this.st === "live") return;
      peer.pc.setConfiguration({ ...peer.pc.getConfiguration(), iceServers });
      const offer = await peer.pc.createOffer({ iceRestart: true });
      await peer.pc.setLocalDescription(offer);
      if (gen !== this.gen) return;
      // Candidates gathered from here on belong to the new restart.
      this.restart = restart;
      this.attemptConnected = false;
      peer.heldLocal ??= [];
      this.armAnswerTimer();
      await this.deps.signaling.restartSession(sessionId, { type: "offer", sdp: offer.sdp ?? "" }, restart, this.camera!);
      if (gen !== this.gen) return;
      this.releaseLocal(peer);
    } catch (err) {
      if (gen === this.gen) this.scheduleRetry(err);
    }
  }

  // --- timers / state ---

  /** No answer in time -> hub-not-answering; once in it, the timer starts the next fresh session instead. */
  private armAnswerTimer(): void {
    this.clear("answerTimer");
    if (this.st === "hub-not-answering") {
      this.answerTimer = setTimeout(() => {
        this.answerTimer = null;
        void this.freshSession(true);
      }, HUB_NOT_ANSWERING_RETRY_MS);
      return;
    }
    this.answerTimer = setTimeout(() => {
      this.answerTimer = null;
      this.cantConnect = false;
      if (this.waitingLabel === "cant-connect") this.waitingLabel = "reconnecting";
      this.setState("hub-not-answering");
      this.armAnswerTimer();
    }, HUB_NOT_ANSWERING_MS);
  }

  private iceServers(): Promise<RTCIceServer[]> {
    return (this.deps.iceServers ?? defaultIceServers)();
  }

  /** What recovery shows: reconnecting, or cant-connect once an answered attempt failed. */
  private recoveringLabel(): NodeState {
    return this.cantConnect ? "cant-connect" : "reconnecting";
  }

  private clear(name: TimerName): void {
    const t = this[name];
    if (t) clearTimeout(t);
    this[name] = null;
  }

  private clearTimers(): void {
    this.clear("disconnectTimer");
    this.clear("fallbackTimer");
    this.clear("answerTimer");
    this.clear("retryTimer");
  }

  private stopTracks(): void {
    this.media?.getTracks().forEach((t) => t.stop());
    this.media = null;
  }

  private setState(s: NodeState, err?: string): void {
    if (s === this.st && err === undefined) return;
    this.st = s;
    for (const cb of [...this.stateCbs]) cb(s, err);
  }
}
