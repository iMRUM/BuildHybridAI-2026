// Hub side of the P11 WebRTC link: the answerer, exposed as an ordinary LiveSource.
// open() watches the source's session doc and answers any session whose answer is still null
// (only while canAnswer(), i.e. this tab holds the hub lock). A new sessionId gets a new peer; a
// higher `restart` on the same session is an ICE restart, renegotiated on the same peer (same
// tracks, same stream). open() resolves once the peer is `connected` (track events fire while the
// offer is applied, before any media flows) and a video track arrived, plus an audio track or 2 s. While live, a new sessionId, the doc disappearing (phone stopped), `failed`, or
// `disconnected` for 10 s ends the source (the phone owns recovery; the hub restarts the source
// and answers the next session). A new peer never answers an ICE-restart offer (restart > 0): its
// DTLS/SCTP would differ, so the phone's existing "cmd" channel could never reach it. The hub waits
// for the phone's fresh session (restart 0) instead.
import type { Source } from "../../rules/model";
import { StreamSource } from "../base";
import type { LiveSource, LiveSourceFactory } from "../types";
import { CommandChannel, type Reply } from "./commands";
import { defaultIceServers, type IceServersFn } from "./iceServers";
import { DEFAULT_ICE_SERVERS, type Cand, type SessionDoc, type SignalingStore } from "./signaling";

export type WebRtcDeps = {
  signaling: SignalingStore;
  createPeer(cfg: RTCConfiguration): RTCPeerConnection;
  /** True while this tab may answer (it holds the hub lock). */
  canAnswer(): boolean;
  now?: () => number;
  /** Builds the remote stream; defaults to `new MediaStream(tracks)` (absent in jsdom). */
  createStream?: (tracks: MediaStreamTrack[]) => MediaStream;
  /** ICE servers for each new peer and each restart answer (P27); defaults to the override or public STUN. */
  iceServers?: IceServersFn;
};

const END_AFTER_DISCONNECTED_MS = 10_000;
const AUDIO_GRACE_MS = 2_000;

/** Everything tied to one RTCPeerConnection (one sessionId). */
type Peer = {
  pc: RTCPeerConnection;
  sessionId: string;
  /** Highest restart claimed for answering; -1 = none yet. */
  restart: number;
  /** Restart whose offer is applied as the remote description; -1 = none yet. */
  appliedRestart: number;
  /** Node candidates waiting for the remote description of their restart. */
  heldNode: Cand[];
  tracks: MediaStreamTrack[];
  channel: RTCDataChannel | null;
  cmd: CommandChannel | null;
  off: (() => void)[];
  disconnectTimer: ReturnType<typeof setTimeout> | null;
  audioTimer: ReturnType<typeof setTimeout> | null;
  /** The 2 s wait for an audio track after the video track is over. */
  audioGraceOver: boolean;
};

export class WebRtcSource extends StreamSource {
  private readonly deps: WebRtcDeps;
  private readonly now: () => number;
  private peer: Peer | null = null;
  private unwatch: (() => void) | null = null;
  /** The last session doc seen (null: none, or deleted). */
  private latest: SessionDoc | null = null;
  /** The session whose ICE servers are being fetched before its peer is created. */
  private pending: { sessionId: string } | null = null;
  /** Resolves the pending open(); null once delivered or closed. */
  private deliver: ((s: MediaStream) => void) | null = null;
  /** The current peer's stream was handed to the base (live or about to be). */
  private delivered = false;
  /** The peer died between delivering the stream and the base marking it live. */
  private endWhenLive = false;
  private rtt: number | null = null;
  private wasLive = false;
  private waitingAt: number | null = null;

  constructor(doc: Source, deps: WebRtcDeps) {
    super(doc, "idle");
    this.deps = deps;
    this.now = deps.now ?? (() => Date.now());
    this.onStatus((s) => {
      if (s === "ended" && this.wasLive && this.waitingAt === null) this.waitingAt = this.now();
      if (s !== "live") return;
      this.wasLive = true;
      this.waitingAt = null;
      if (this.endWhenLive) {
        this.endWhenLive = false;
        // After this status emission finishes, so every listener sees "live" before "ended".
        queueMicrotask(() => this.markEnded());
      }
    });
  }

  lastRttMs(): number | null {
    return this.rtt;
  }

  everLive(): boolean {
    return this.wasLive;
  }

  /** When the phone was lost after having been live; kept through ended, idle and starting, cleared when live again. */
  waitingSince(): number | null {
    return this.waitingAt;
  }

  async ping(): Promise<number> {
    const rtt = await this.openChannel().ping();
    this.rtt = rtt;
    return rtt;
  }

  send(cmd: { type: string; [k: string]: unknown }, opts?: { timeoutMs?: number }): Promise<Reply> {
    try {
      return this.openChannel().send(cmd, opts);
    } catch (err) {
      return Promise.reject(err);
    }
  }

  private openChannel(): CommandChannel {
    const p = this.peer;
    if (!p?.cmd || p.channel?.readyState !== "open") throw new Error("phone not connected");
    return p.cmd;
  }

  protected open(): Promise<MediaStream> {
    if (this.wasLive && this.waitingAt === null) this.waitingAt = this.now();
    this.delivered = false;
    this.endWhenLive = false;
    return new Promise<MediaStream>((resolve) => {
      this.deliver = resolve;
      this.unwatch = this.deps.signaling.watchSession(
        (d) => this.onSessionDoc(d),
        (err) => console.warn("webrtc: watching the session failed", err),
      );
    });
  }

  protected override close(): void {
    this.unwatch?.();
    this.unwatch = null;
    this.latest = null;
    this.pending = null;
    this.deliver = null;
    this.dropPeer();
  }

  // --- session doc ---

  private onSessionDoc(doc: SessionDoc | null): void {
    this.latest = doc;
    if (!doc) {
      if (this.delivered) this.endLive(); // the phone stopped
      return;
    }
    const peer = this.peer;
    if (peer && doc.sessionId !== peer.sessionId) {
      if (this.delivered) return this.endLive();
      this.dropPeer(); // the phone gave up on the session we were setting up
    }
    if (doc.answer !== null || !this.deps.canAnswer()) return;
    const cur = this.peer;
    if (cur) {
      if (doc.restart > cur.restart) void this.answer(cur, doc);
      return;
    }
    if (doc.restart > 0) return; // see header: wait for the phone's fresh session
    if (this.pending?.sessionId === doc.sessionId) return; // already fetching ICE servers for it
    void this.answerFresh(doc.sessionId);
  }

  /** Fetches ICE servers, then answers the session with a new peer if it is still the one to answer. */
  private async answerFresh(sessionId: string): Promise<void> {
    const token = { sessionId };
    this.pending = token;
    // An injected IceServersFn may reject: answer over public STUN rather than not at all.
    const iceServers = await this.iceServers().catch(() => DEFAULT_ICE_SERVERS);
    if (this.pending !== token) return; // superseded by a newer session or close()
    this.pending = null;
    const doc = this.latest;
    if (!this.unwatch || this.peer || doc?.sessionId !== sessionId || doc.answer !== null || doc.restart > 0) return;
    if (!this.deps.canAnswer()) return;
    void this.answer(this.newPeer(sessionId, iceServers), doc);
  }

  private iceServers(): Promise<RTCIceServer[]> {
    return (this.deps.iceServers ?? defaultIceServers)();
  }

  private async answer(peer: Peer, doc: SessionDoc): Promise<void> {
    peer.restart = doc.restart; // claim it so a repeat emission does not answer twice
    const { pc } = peer;
    try {
      if (doc.restart > 0) {
        // Fresh credentials: the peer's may have expired since it was created.
        // A rejected fetch keeps the peer's current servers; the restart is still answered.
        const iceServers = await this.iceServers().catch(() => null);
        if (this.peer !== peer || peer.restart !== doc.restart) return;
        if (iceServers) pc.setConfiguration({ ...pc.getConfiguration(), iceServers });
      }
      await pc.setRemoteDescription({ type: "offer", sdp: doc.offer.sdp });
      if (this.peer !== peer) return;
      peer.appliedRestart = doc.restart;
      const ready = peer.heldNode.filter((c) => c.restart === doc.restart);
      peer.heldNode = peer.heldNode.filter((c) => c.restart > doc.restart);
      ready.forEach((c) => this.applyNodeCandidate(peer, c));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      if (this.peer !== peer) return;
      const wrote = await this.deps.signaling.setAnswer(doc.sessionId, doc.restart, { type: "answer", sdp: answer.sdp ?? "" });
      // Not written: another tab answered first, or the doc moved on. Before going live, drop the
      // peer (it would never connect) unless a newer emission already took it over: a new session
      // replaced it, or a newer restart was claimed on it.
      if (!wrote && !this.delivered && this.peer === peer && peer.restart === doc.restart) this.dropPeer();
    } catch (err) {
      if (this.peer !== peer) return;
      console.warn("webrtc: answering failed", err);
      // Not live yet: drop the half-set-up peer so the next offer starts clean. While live, the
      // phone's own fallback (a fresh session) ends this source.
      if (!this.delivered) this.dropPeer();
    }
  }

  // --- peer ---

  private newPeer(sessionId: string, iceServers: RTCIceServer[]): Peer {
    const { signaling, createPeer } = this.deps;
    const pc = createPeer({ iceServers });
    const peer: Peer = {
      pc,
      sessionId,
      restart: -1,
      appliedRestart: -1,
      heldNode: [],
      tracks: [],
      channel: null,
      cmd: null,
      off: [],
      disconnectTimer: null,
      audioTimer: null,
      audioGraceOver: false,
    };
    this.peer = peer;
    const onIce = (e: RTCPeerConnectionIceEvent) => {
      if (!e.candidate || this.peer !== peer) return; // null = end of candidates
      void signaling
        .addCandidate("hub", {
          sessionId,
          restart: peer.restart,
          candidate: e.candidate.candidate,
          sdpMid: e.candidate.sdpMid,
          sdpMLineIndex: e.candidate.sdpMLineIndex,
        })
        .catch((err) => console.debug("webrtc: sending a hub candidate failed", err));
    };
    const onTrack = (e: RTCTrackEvent) => {
      if (this.peer === peer) this.onTrack(peer, e.track);
    };
    const onChannel = (e: RTCDataChannelEvent) => {
      if (this.peer !== peer || e.channel.label !== "cmd") return;
      peer.cmd?.close();
      peer.channel = e.channel;
      peer.cmd = new CommandChannel(e.channel, { now: this.now });
    };
    const onConn = () => {
      if (this.peer === peer) this.onConnectionState(peer);
    };
    pc.addEventListener("icecandidate", onIce);
    pc.addEventListener("track", onTrack);
    pc.addEventListener("datachannel", onChannel);
    pc.addEventListener("connectionstatechange", onConn);
    peer.off.push(
      () => pc.removeEventListener("icecandidate", onIce),
      () => pc.removeEventListener("track", onTrack),
      () => pc.removeEventListener("datachannel", onChannel),
      () => pc.removeEventListener("connectionstatechange", onConn),
    );
    peer.off.push(
      signaling.watchCandidates(
        "node",
        sessionId,
        (c) => this.onNodeCandidate(peer, c),
        (err) => console.warn("webrtc: watching phone candidates failed", err),
      ),
    );
    return peer;
  }

  private dropPeer(): void {
    const peer = this.peer;
    if (!peer) return;
    this.peer = null;
    peer.off.forEach((f) => f());
    if (peer.disconnectTimer) clearTimeout(peer.disconnectTimer);
    if (peer.audioTimer) clearTimeout(peer.audioTimer);
    peer.cmd?.close();
    peer.pc.close();
  }

  private onNodeCandidate(peer: Peer, c: Cand): void {
    if (this.peer !== peer || c.restart < peer.appliedRestart) return;
    if (c.restart === peer.appliedRestart) this.applyNodeCandidate(peer, c);
    else peer.heldNode.push(c);
  }

  private applyNodeCandidate(peer: Peer, c: Cand): void {
    peer.pc
      .addIceCandidate({ candidate: c.candidate, sdpMid: c.sdpMid, sdpMLineIndex: c.sdpMLineIndex })
      .catch((err) => console.debug("webrtc: applying a phone candidate failed", err));
  }

  private onTrack(peer: Peer, track: MediaStreamTrack): void {
    if (this.delivered) return;
    peer.tracks.push(track);
    const hasVideo = peer.tracks.some((t) => t.kind === "video");
    if (hasVideo && !peer.tracks.some((t) => t.kind === "audio") && !peer.audioGraceOver) {
      peer.audioTimer ??= setTimeout(() => {
        peer.audioTimer = null;
        peer.audioGraceOver = true;
        if (this.peer === peer) this.maybeDeliver(peer);
      }, AUDIO_GRACE_MS);
    }
    this.maybeDeliver(peer);
  }

  /** Delivers the stream once the peer is connected and its tracks are ready. */
  private maybeDeliver(peer: Peer): void {
    if (peer.pc.connectionState !== "connected") return;
    if (!peer.tracks.some((t) => t.kind === "video")) return;
    if (!peer.audioGraceOver && !peer.tracks.some((t) => t.kind === "audio")) return;
    this.deliverStream(peer);
  }

  private deliverStream(peer: Peer): void {
    if (peer.audioTimer) clearTimeout(peer.audioTimer);
    peer.audioTimer = null;
    const deliver = this.deliver;
    if (!deliver || this.delivered) return;
    this.delivered = true;
    this.deliver = null;
    const make = this.deps.createStream ?? ((tracks: MediaStreamTrack[]) => new MediaStream(tracks));
    deliver(make(peer.tracks));
  }

  private onConnectionState(peer: Peer): void {
    const s = peer.pc.connectionState;
    if (s === "connected") {
      if (peer.disconnectTimer) clearTimeout(peer.disconnectTimer);
      peer.disconnectTimer = null;
      if (!this.delivered) this.maybeDeliver(peer);
    } else if (s === "disconnected") {
      peer.disconnectTimer ??= setTimeout(() => {
        peer.disconnectTimer = null;
        if (this.peer === peer) this.peerDead();
      }, END_AFTER_DISCONNECTED_MS);
    } else if (s === "failed") {
      this.peerDead();
    }
  }

  /** Not live yet: wait for the phone's next offer on a fresh peer. Live: end. */
  private peerDead(): void {
    if (this.delivered) this.endLive();
    else this.dropPeer();
  }

  private endLive(): void {
    if (this.status() === "live") this.markEnded();
    else {
      // Delivered but the base has not marked it live yet (same tick): end once it does.
      this.dropPeer();
      this.endWhenLive = true;
    }
  }
}

export function isWebRtcSource(s: LiveSource): s is WebRtcSource {
  return s instanceof WebRtcSource;
}

export function webrtcFactory(deps: (doc: Source) => WebRtcDeps): LiveSourceFactory {
  return (doc) => new WebRtcSource(doc, deps(doc));
}
