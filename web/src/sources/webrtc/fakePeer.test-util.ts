// Fake RTCPeerConnection subset + linked fake data channels for the phone node / hub tests (P11).
// Linking: when two peers each have a local and a remote description set, the newest unlinked
// other peer is linked automatically: a data channel created on one appears as a "datachannel"
// event on the other and both ends open. Call `a.connect(b)` to link explicitly instead.

type Listener = (e: any) => void;

class Emitter {
  private listeners = new Map<string, Set<Listener>>();
  addEventListener(type: string, f: Listener): void {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type)!.add(f);
  }
  removeEventListener(type: string, f: Listener): void {
    this.listeners.get(type)?.delete(f);
  }
  emit(type: string, event: object = {}): void {
    const e = { type, ...event };
    for (const f of [...(this.listeners.get(type) ?? [])]) f(e);
    (this as any)[`on${type}`]?.(e);
  }
}

export class FakeMediaTrack extends Emitter {
  readyState: "live" | "ended" = "live";
  contentHint = "";
  constructor(readonly kind: "video" | "audio" = "video") {
    super();
  }
  stop(): void {
    this.readyState = "ended";
  }
}

export class FakeMediaStream {
  constructor(private tracks: FakeMediaTrack[] = []) {}
  getTracks(): FakeMediaTrack[] {
    return [...this.tracks];
  }
  getVideoTracks(): FakeMediaTrack[] {
    return this.tracks.filter((t) => t.kind === "video");
  }
}

export class FakeDataChannel extends Emitter {
  readyState: RTCDataChannelState = "connecting";
  sent: unknown[] = [];
  peer: FakeDataChannel | null = null;
  constructor(readonly label: string, readonly options: RTCDataChannelInit = {}) {
    super();
  }
  send(data: any): void {
    if (this.readyState !== "open") throw new Error("InvalidStateError: channel not open");
    this.sent.push(data);
    const other = this.peer;
    if (other?.readyState === "open") other.emit("message", { data });
  }
  close(): void {
    if (this.readyState === "closed") return;
    this.readyState = "closed";
    this.emit("close");
    this.peer?.close();
  }
  open(): void {
    this.readyState = "open";
    this.emit("open");
  }
}

function invalidState(msg: string): DOMException {
  return new DOMException(msg, "InvalidStateError");
}

export class FakePeer extends Emitter {
  connectionState: RTCPeerConnectionState = "new";
  localDescription: RTCSessionDescription | null = null;
  remoteDescription: RTCSessionDescription | null = null;
  offers: (RTCOfferOptions | undefined)[] = [];
  addedTracks: { track: FakeMediaTrack; streams: FakeMediaStream[] }[] = [];
  addedCandidates: (RTCIceCandidateInit | null | undefined)[] = [];
  channels: FakeDataChannel[] = [];
  closed = false;
  /** Every setConfiguration call, in order. */
  configs: RTCConfiguration[] = [];
  private linked = false;
  private seq = 0;

  constructor(
    readonly config: RTCConfiguration,
    private readonly all: FakePeer[],
  ) {
    super();
  }

  getConfiguration(): RTCConfiguration {
    return this.configs.at(-1) ?? this.config;
  }
  setConfiguration(c: RTCConfiguration): void {
    this.configs.push(c);
  }
  addTrack(track: FakeMediaTrack, ...streams: FakeMediaStream[]) {
    this.addedTracks.push({ track, streams });
    return {};
  }
  createDataChannel(label: string, options?: RTCDataChannelInit): FakeDataChannel {
    const ch = new FakeDataChannel(label, options);
    this.channels.push(ch);
    return ch;
  }
  async createOffer(options?: RTCOfferOptions): Promise<RTCSessionDescriptionInit> {
    this.offers.push(options);
    return { type: "offer", sdp: `fake-offer-${++this.seq}` };
  }
  async createAnswer(): Promise<RTCSessionDescriptionInit> {
    if (this.remoteDescription?.type !== "offer") throw invalidState("createAnswer needs a remote offer");
    return { type: "answer", sdp: `fake-answer-${++this.seq}` };
  }
  async setLocalDescription(desc?: RTCLocalSessionDescriptionInit): Promise<void> {
    // No argument: implicit description, an answer if a remote offer is pending, else an offer.
    const d = desc?.type ? desc : this.remoteDescription?.type === "offer" ? await this.createAnswer() : await this.createOffer();
    this.localDescription = d as RTCSessionDescription;
    this.maybeLink();
  }
  async setRemoteDescription(desc: RTCSessionDescriptionInit): Promise<void> {
    this.remoteDescription = desc as RTCSessionDescription;
    this.maybeLink();
  }
  async addIceCandidate(c?: RTCIceCandidateInit | null): Promise<void> {
    if (!this.remoteDescription) throw invalidState("addIceCandidate before remote description");
    this.addedCandidates.push(c);
  }
  close(): void {
    this.closed = true;
    this.connectionState = "closed"; // real peers fire no connectionstatechange on close()
    this.channels.forEach((c) => c.close());
  }

  // --- test hooks ---
  setConnectionState(s: RTCPeerConnectionState): void {
    this.connectionState = s;
    this.emit("connectionstatechange");
  }
  /** Fires a `track` event with a fake track + stream; returns the track. */
  emitTrack(kind: "video" | "audio" = "video"): FakeMediaTrack {
    const track = new FakeMediaTrack(kind);
    this.emit("track", { track, streams: [new FakeMediaStream([track])] });
    return track;
  }
  /** Fires `icecandidate`; `null` is the end-of-candidates event. */
  emitCandidate(candidate: string | null): void {
    const init = { candidate: candidate ?? "", sdpMid: "0", sdpMLineIndex: 0 };
    this.emit("icecandidate", {
      candidate: candidate === null ? null : { ...init, toJSON: () => init },
    });
  }
  /** Links the data channels of this peer and `other` (channels created on either side). */
  connect(other: FakePeer): void {
    if (this.linked || other.linked) return;
    this.linked = other.linked = true;
    const pairs = [
      { to: other, chs: [...this.channels] },
      { to: this, chs: [...other.channels] },
    ];
    for (const { to, chs } of pairs) {
      for (const ch of chs) {
        const remote = new FakeDataChannel(ch.label, ch.options);
        to.channels.push(remote);
        ch.peer = remote;
        remote.peer = ch;
        to.emit("datachannel", { channel: remote });
        remote.open();
        ch.open();
      }
    }
  }

  private maybeLink(): void {
    if (this.linked || !this.localDescription || !this.remoteDescription) return;
    const other = [...this.all]
      .reverse()
      .find((p) => p !== this && !p.closed && !p.linked && p.localDescription && p.remoteDescription);
    if (other) this.connect(other);
  }
}

// Compile-time check: the typed members of the fake match the real RTCPeerConnection. Members whose
// types involve fakes (tracks, channels, events) are checked by name only.
type PeerSubset = Pick<
  RTCPeerConnection,
  | "connectionState"
  | "localDescription"
  | "remoteDescription"
  | "setLocalDescription"
  | "setRemoteDescription"
  | "addIceCandidate"
  | "close"
>;
type NamedMembers = { [K in "createOffer" | "createAnswer" | "createDataChannel" | "addTrack" | "addEventListener" | "removeEventListener"]: RTCPeerConnection[K] extends (...a: any[]) => any ? (...a: any[]) => any : never };
// createOffer/createAnswer are overloaded on the real type: check the promise form we use.
type PromiseForms = {
  createOffer: (o?: RTCOfferOptions) => Promise<RTCSessionDescriptionInit>;
  createAnswer: () => Promise<RTCSessionDescriptionInit>;
};
export const _realPeerHasForms = (p: RTCPeerConnection): PromiseForms => p;
export const _peerCheck = (p: FakePeer): PeerSubset & NamedMembers & PromiseForms => p;

export function createFakePeerPair(): { factory(cfg: RTCConfiguration): RTCPeerConnection; peers: FakePeer[] } {
  const peers: FakePeer[] = [];
  return {
    peers,
    factory(cfg) {
      const p = new FakePeer(cfg, peers);
      peers.push(p);
      return p as unknown as RTCPeerConnection;
    },
  };
}
