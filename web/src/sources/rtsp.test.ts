import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Source } from "../rules/model";
import type { SourceBinding } from "./types";
import { createRtspSource, GO2RTC_HINT, RELAY_MESSAGES, webrtcUrl, wsUrl } from "./rtsp";

class FakeTrack extends EventTarget {
  stopped = false;
  constructor(readonly kind: "video" | "audio") {
    super();
  }
  stop() {
    this.stopped = true;
  }
}

class FakeMediaStream {
  constructor(private readonly tracks: FakeTrack[] = []) {}
  getTracks() {
    return this.tracks;
  }
  getAudioTracks() {
    return this.tracks.filter((t) => t.kind === "audio");
  }
  getVideoTracks() {
    return this.tracks.filter((t) => t.kind === "video");
  }
}

class FakePeer extends EventTarget {
  transceivers: { kind: string; direction: string }[] = [];
  localDescription: { type: string; sdp: string } | null = null;
  remote: { type: string; sdp: string } | null = null;
  iceGatheringState = "new";
  connectionState = "new";
  closed = false;
  videoBytes = 0;
  async getStats() {
    return new Map([["v", { type: "inbound-rtp", kind: "video", bytesReceived: this.videoBytes }]]);
  }
  addTransceiver(kind: string, init: { direction: string }) {
    this.transceivers.push({ kind, direction: init.direction });
  }
  async createOffer() {
    return { type: "offer", sdp: "OFFER-SDP" };
  }
  async setLocalDescription(d: { type: string; sdp: string }) {
    this.localDescription = d;
    this.iceGatheringState = "complete";
  }
  async setRemoteDescription(d: { type: string; sdp: string }) {
    this.remote = d;
  }
  emitTrack(kind: "video" | "audio"): FakeTrack {
    const track = new FakeTrack(kind);
    const ev = Object.assign(new Event("track"), { track });
    this.dispatchEvent(ev);
    return track;
  }
  setConnectionState(s: string) {
    this.connectionState = s;
    this.dispatchEvent(new Event("connectionstatechange"));
  }
  close() {
    this.closed = true;
  }
}

const AV: Source = { id: "r1", name: "Porch cam", room: "Porch", kind: "rtsp", modalities: ["video", "audio"] };
const V: Source = { ...AV, modalities: ["video"] };
const binding = { go2rtcUrl: "http://localhost:1984", go2rtcStream: "fakecam" };

function setup(
  opts: {
    fetch?: typeof fetch;
    tracks?: ("video" | "audio")[];
    timeoutMs?: number;
    doc?: Source;
    staleMs?: number;
    binding?: SourceBinding;
    fetchTimeoutMs?: number;
  } = {},
) {
  const peer = new FakePeer();
  const fetchFn =
    opts.fetch ?? (vi.fn(async () => new Response("ANSWER-SDP", { status: 201 })) as unknown as typeof fetch);
  const s = createRtspSource(opts.doc ?? AV, opts.binding ?? binding, {
    fetch: fetchFn,
    ...(opts.fetchTimeoutMs !== undefined && { fetchTimeoutMs: opts.fetchTimeoutMs }),
    createPeer: () => {
      // Emit tracks once the answer is set, like a real peer.
      const orig = peer.setRemoteDescription.bind(peer);
      peer.setRemoteDescription = async (d) => {
        await orig(d);
        queueMicrotask(() => (opts.tracks ?? ["video", "audio"]).forEach((k) => peer.emitTrack(k)));
      };
      return peer as unknown as RTCPeerConnection;
    },
    timeoutMs: opts.timeoutMs ?? 50,
    stallCheckMs: 10,
    staleMs: opts.staleMs ?? 60_000,
  });
  return { s, peer, fetchFn };
}

beforeEach(() => {
  vi.stubGlobal("MediaStream", FakeMediaStream);
});
afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

describe("webrtcUrl", () => {
  it("joins the address and encoded stream name, ignoring a trailing slash", () => {
    expect(webrtcUrl("http://localhost:1984/", "fake cam")).toBe("http://localhost:1984/api/webrtc?src=fake%20cam");
    expect(webrtcUrl("http://localhost:1984", "fakecam")).toBe("http://localhost:1984/api/webrtc?src=fakecam");
  });
});

describe("wsUrl", () => {
  it("turns the go2rtc address into its /api/ws URL with the stream URL as src and a name", () => {
    expect(wsUrl("http://localhost:1984/", "rtsp://u:p@ss@h/1", "hg-abc")).toBe(
      "ws://localhost:1984/api/ws?src=rtsp%3A%2F%2Fu%3Ap%40ss%40h%2F1&name=hg-abc",
    );
    expect(wsUrl("https://cams.home:1984", "rtmp://h/x", "hg-1")).toBe("wss://cams.home:1984/api/ws?src=rtmp%3A%2F%2Fh%2Fx&name=hg-1");
  });
});

/** go2rtc's /api/ws as the hub sees it: JSON messages, answer then trickled candidates. */
class FakeSocket extends EventTarget {
  sent: { type: string; value: string }[] = [];
  closed = false;
  constructor(
    readonly url: string,
    private readonly behaviour: "answer" | "refuse" | "error" | "silent" | "manual" = "answer",
  ) {
    super();
    queueMicrotask(() => {
      if (behaviour === "refuse") {
        this.dispatchEvent(new Event("error"));
        this.dispatchEvent(new Event("close"));
      } else this.dispatchEvent(new Event("open"));
    });
  }
  send(data: string) {
    const msg = JSON.parse(data) as { type: string; value: string };
    this.sent.push(msg);
    if (msg.type !== "webrtc/offer") return;
    queueMicrotask(() => {
      if (this.behaviour === "error") return this.emit({ type: "error", value: "streams: unsupported scheme" });
      if (this.behaviour === "silent" || this.behaviour === "manual") return;
      this.emit({ type: "webrtc/answer", value: "WS-ANSWER" });
      this.emit({ type: "webrtc/candidate", value: "candidate:1 1 udp 1 127.0.0.1 8555 typ host" });
    });
  }
  emit(msg: object) {
    this.dispatchEvent(Object.assign(new Event("message"), { data: JSON.stringify(msg) }));
  }
  answerNow() {
    this.emit({ type: "webrtc/answer", value: "WS-ANSWER" });
    this.emit({ type: "webrtc/candidate", value: "candidate:9 1 udp 1 127.0.0.1 8555 typ host" });
  }
  close() {
    if (this.closed) return;
    this.closed = true;
    queueMicrotask(() => this.dispatchEvent(new Event("close")));
  }
}

describe("RtspSource", () => {
  it("posts the offer to go2rtc and goes live with the received tracks", async () => {
    const { s, peer, fetchFn } = setup();
    const stream = await s.start();
    expect(fetchFn).toHaveBeenCalledWith(
      "http://localhost:1984/api/webrtc?src=fakecam",
      expect.objectContaining({ method: "POST", headers: { "Content-Type": "application/sdp" }, body: "OFFER-SDP" }),
    );
    expect(peer.remote).toEqual({ type: "answer", sdp: "ANSWER-SDP" });
    expect(stream.getTracks().map((t) => t.kind)).toEqual(["video", "audio"]);
    expect(peer.transceivers).toEqual([
      { kind: "video", direction: "recvonly" },
      { kind: "audio", direction: "recvonly" },
    ]);
    expect(s.status()).toBe("live");
  });

  it("asks only for video when the source has no audio", async () => {
    const { s, peer } = setup({ doc: V, tracks: ["video"] });
    await s.start();
    expect(peer.transceivers).toEqual([{ kind: "video", direction: "recvonly" }]);
  });

  it("unreachable go2rtc gives the start hint", async () => {
    const { s, peer } = setup({ fetch: vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))) as unknown as typeof fetch });
    const msg = "go2rtc is not running at http://localhost:1984. Start it with tools/go2rtc/run.sh";
    const errors: (string | undefined)[] = [];
    s.onStatus((_st, err) => errors.push(err));
    await expect(s.start()).rejects.toThrow(msg);
    expect(s.status()).toBe("error");
    expect(errors.at(-1)).toBe(msg);
    expect(GO2RTC_HINT).toBe("Start it with tools/go2rtc/run.sh");
    expect(peer.closed).toBe(true);
  });

  it("a go2rtc request that never answers times out with the start hint", async () => {
    let signal: AbortSignal | undefined;
    const hang = vi.fn((_u: string, init: RequestInit) => {
      signal = init.signal ?? undefined;
      return new Promise<Response>(() => {});
    }) as unknown as typeof fetch;
    const { s } = setup({ fetch: hang, fetchTimeoutMs: 30 });
    await expect(s.start()).rejects.toThrow(/go2rtc is not running at http:\/\/localhost:1984\. Start it with tools\/go2rtc\/run\.sh/);
    expect(signal?.aborted).toBe(true);
  });

  describe("a stream-URL binding (signals over /api/ws so go2rtc keeps the URL in memory)", () => {
    const urlBinding = { go2rtcUrl: "http://localhost:1984/", streamUrl: "rtsp://u:p@ss@h/1" };
    function wsSetup(behaviour: ConstructorParameters<typeof FakeSocket>[1] = "answer", fetchTimeoutMs?: number) {
      const sockets: FakeSocket[] = [];
      const peer = new FakePeer();
      const candidates: unknown[] = [];
      Object.assign(peer, { addIceCandidate: async (c: unknown) => void candidates.push(c) });
      const fetchFn = vi.fn();
      const s = createRtspSource(AV, urlBinding, {
        fetch: fetchFn as unknown as typeof fetch,
        createSocket: (url) => {
          const ws = new FakeSocket(url, behaviour);
          sockets.push(ws);
          return ws as unknown as WebSocket;
        },
        createPeer: () => {
          const orig = peer.setRemoteDescription.bind(peer);
          peer.setRemoteDescription = async (d) => {
            await orig(d);
            queueMicrotask(() => ["video", "audio"].forEach((k) => peer.emitTrack(k as "video" | "audio")));
          };
          return peer as unknown as RTCPeerConnection;
        },
        timeoutMs: 50,
        stallCheckMs: 10,
        staleMs: 60_000,
        ...(fetchTimeoutMs !== undefined && { fetchTimeoutMs }),
      });
      return { s, peer, sockets, candidates, fetchFn };
    }

    it("sends the offer over /api/ws with src and name, and goes live on the answer", async () => {
      const { s, peer, sockets, candidates, fetchFn } = wsSetup();
      expect(s.name).toBe("Porch cam");
      await s.start();
      expect(sockets[0].url).toBe("ws://localhost:1984/api/ws?src=rtsp%3A%2F%2Fu%3Ap%40ss%40h%2F1&name=hg-r1");
      expect(sockets[0].sent).toEqual([{ type: "webrtc/offer", value: "OFFER-SDP" }]);
      expect(peer.remote).toEqual({ type: "answer", sdp: "WS-ANSWER" });
      expect(candidates).toEqual([{ candidate: "candidate:1 1 udp 1 127.0.0.1 8555 typ host", sdpMid: "0" }]);
      expect(fetchFn).not.toHaveBeenCalled();
      expect(s.status()).toBe("live");
    });

    it("a refused socket for a home-network URL gives the home message (P86)", async () => {
      const { s, peer } = wsSetup("refuse");
      await expect(s.start()).rejects.toThrow(RELAY_MESSAGES.home);
      expect(peer.closed).toBe(true);
    });

    it("passes on go2rtc's error message", async () => {
      const { s } = wsSetup("error");
      await expect(s.start()).rejects.toThrow("go2rtc: streams: unsupported scheme");
    });

    it("an open socket that never answers says the camera did not answer (P86)", async () => {
      const { s, sockets } = wsSetup("silent", 30);
      await expect(s.start()).rejects.toThrow(RELAY_MESSAGES.noanswer);
      expect(sockets[0].closed).toBe(true);
    });

    function raceSetup() {
      const sockets: FakeSocket[] = [];
      const peers: FakePeer[] = [];
      const candidates: unknown[][] = [];
      const s = createRtspSource(V, urlBinding, {
        createSocket: (url) => {
          const ws = new FakeSocket(url, sockets.length === 0 ? "manual" : "answer");
          sockets.push(ws);
          return ws as unknown as WebSocket;
        },
        createPeer: () => {
          const p = new FakePeer();
          const mine: unknown[] = [];
          candidates.push(mine);
          Object.assign(p, { addIceCandidate: async (c: unknown) => void mine.push(c) });
          const orig = p.setRemoteDescription.bind(p);
          p.setRemoteDescription = async (d) => {
            await orig(d);
            queueMicrotask(() => p.emitTrack("video"));
          };
          peers.push(p);
          return p as unknown as RTCPeerConnection;
        },
        timeoutMs: 50,
        stallCheckMs: 10,
        staleMs: 60_000,
      });
      return { s, sockets, peers, candidates };
    }

    it("a late answer on a stopped start's socket does not touch the new session", async () => {
      const { s, sockets, peers, candidates } = raceSetup();
      const first = s.start().catch((e: unknown) => e);
      await new Promise((r) => setTimeout(r, 0));
      s.stop();
      await s.start();
      sockets[0].answerNow();
      await first;
      await new Promise((r) => setTimeout(r, 0));
      expect(peers[0].closed).toBe(true);
      expect(sockets[0].closed).toBe(true);
      expect(peers[1].closed).toBe(false);
      expect(sockets[1].closed).toBe(false);
      expect(candidates[1]).toHaveLength(1);
      expect(s.status()).toBe("live");
      s.stop();
      expect(sockets[1].closed).toBe(true);
    });

    it("a start stopped while gathering ICE opens no socket and leaves the new session alone", async () => {
      const sockets: FakeSocket[] = [];
      const peers: FakePeer[] = [];
      const candidates: unknown[][] = [];
      const s = createRtspSource(V, urlBinding, {
        createSocket: (url) => {
          const ws = new FakeSocket(url, "answer");
          sockets.push(ws);
          return ws as unknown as WebSocket;
        },
        createPeer: () => {
          const p = new FakePeer();
          const mine: unknown[] = [];
          candidates.push(mine);
          Object.assign(p, { addIceCandidate: async (c: unknown) => void mine.push(c) });
          if (peers.length === 0) {
            // First peer: gathering stays "new" until the test finishes it.
            p.setLocalDescription = async (d) => void (p.localDescription = d);
          }
          const orig = p.setRemoteDescription.bind(p);
          p.setRemoteDescription = async (d) => {
            await orig(d);
            queueMicrotask(() => p.emitTrack("video"));
          };
          peers.push(p);
          return p as unknown as RTCPeerConnection;
        },
        timeoutMs: 50,
        stallCheckMs: 10,
        staleMs: 60_000,
      });
      const first = s.start().catch((e: unknown) => e);
      await new Promise((r) => setTimeout(r, 0));
      s.stop();
      await s.start();
      peers[0].iceGatheringState = "complete";
      peers[0].dispatchEvent(new Event("icegatheringstatechange"));
      await first;
      await new Promise((r) => setTimeout(r, 0));
      expect(sockets).toHaveLength(1);
      expect(sockets[0].closed).toBe(false);
      expect(candidates[1]).toHaveLength(1);
      expect(s.status()).toBe("live");
      s.stop();
      expect(sockets[0].closed).toBe(true);
    });

    it("stop() closes the socket and the connection", async () => {
      const { s, peer, sockets } = wsSetup();
      await s.start();
      s.stop();
      expect(sockets[0].closed).toBe(true);
      expect(peer.closed).toBe(true);
    });
  });

  it("a late open() after stop and restart does not close the new connection", async () => {
    const peers: FakePeer[] = [];
    let releaseFirst: (r: Response) => void = () => {};
    let calls = 0;
    const fetchFn = vi.fn(() => {
      calls++;
      if (calls === 1) return new Promise<Response>((r) => (releaseFirst = r));
      return Promise.resolve(new Response("ANSWER-SDP", { status: 201 }));
    }) as unknown as typeof fetch;
    const s = createRtspSource(V, binding, {
      fetch: fetchFn,
      createPeer: () => {
        const p = new FakePeer();
        const orig = p.setRemoteDescription.bind(p);
        p.setRemoteDescription = async (d) => {
          await orig(d);
          queueMicrotask(() => p.emitTrack("video"));
        };
        peers.push(p);
        return p as unknown as RTCPeerConnection;
      },
      timeoutMs: 50,
      stallCheckMs: 10,
      staleMs: 60_000,
    });
    const first = s.start().catch((e: unknown) => e);
    await new Promise((r) => setTimeout(r, 0));
    s.stop();
    await s.start();
    expect(s.status()).toBe("live");
    releaseFirst(new Response("ANSWER-SDP", { status: 201 }));
    await first;
    await new Promise((r) => setTimeout(r, 0));
    expect(peers).toHaveLength(2);
    expect(peers[0].closed).toBe(true);
    expect(peers[1].closed).toBe(false);
    expect(s.status()).toBe("live");
    s.stop();
  });

  it("passes on go2rtc's error text for an unknown stream", async () => {
    const { s } = setup({ fetch: vi.fn(async () => new Response("stream not found", { status: 404 })) as unknown as typeof fetch });
    await expect(s.start()).rejects.toThrow(/stream not found/);
  });

  it("goes live with video alone when the expected audio never arrives", async () => {
    const { s } = setup({ tracks: ["video"] });
    const stream = await s.start();
    expect(stream.getTracks().map((t) => t.kind)).toEqual(["video"]);
  });

  it("fails when no video arrives", async () => {
    const { s } = setup({ tracks: [] });
    await expect(s.start()).rejects.toThrow(/no video from go2rtc/);
  });

  it("ends when the connection to go2rtc fails", async () => {
    const { s, peer } = setup();
    await s.start();
    peer.setConnectionState("failed");
    expect(s.status()).toBe("ended");
  });

  it("ends when go2rtc stops sending video (camera gone, link still up)", async () => {
    const { s } = setup({ staleMs: 40 });
    await s.start();
    await new Promise((r) => setTimeout(r, 120));
    expect(s.status()).toBe("ended");
  });

  it("stays live while video keeps arriving", async () => {
    const { s, peer } = setup({ staleMs: 40 });
    await s.start();
    const feed = setInterval(() => (peer.videoBytes += 1000), 5);
    await new Promise((r) => setTimeout(r, 120));
    clearInterval(feed);
    expect(s.status()).toBe("live");
    s.stop();
  });

  it("stop() closes the connection and removes the audio element", async () => {
    const { s, peer } = setup();
    await s.start();
    expect(document.querySelectorAll("audio").length).toBe(1);
    s.stop();
    expect(peer.closed).toBe(true);
    expect(document.querySelectorAll("audio").length).toBe(0);
  });

  it("needs setting up on a hub without a binding", async () => {
    for (const b of [undefined, { go2rtcUrl: "http://localhost:1984" }, { streamUrl: "rtsp://h/1" }, { go2rtcStream: "x" }]) {
      const s = createRtspSource(AV, b);
      expect(s.status()).toBe("needs-input");
      await expect(s.start()).rejects.toThrow(/set up this RTSP camera on this hub/);
    }
  });
});

describe("relay routing for stream URLs (P86)", () => {
  const PUBLIC = "rtsp://rtsp.rtsplink.com/live/people";
  const PRIVATE = "rtsp://192.168.1.50/stream1";

  /** A socket that answers, or sends one message then closes, as the hosted guard does. */
  function setup(
    streamUrl: string,
    deps: { relayUrl?: string; idToken?: () => Promise<string | null> } = {},
    behaviour: ConstructorParameters<typeof FakeSocket>[1] | { refuseWith: string } = "answer",
    fetchTimeoutMs = 30,
  ) {
    const sockets: FakeSocket[] = [];
    const peer = new FakePeer();
    Object.assign(peer, { addIceCandidate: async () => {} });
    const s = createRtspSource(AV, { go2rtcUrl: "http://localhost:1984", streamUrl }, {
      relayUrl: "https://relay.example",
      idToken: async () => "T",
      ...deps,
      fetch: vi.fn() as unknown as typeof fetch,
      createSocket: (url) => {
        const ws =
          typeof behaviour === "object"
            ? new FakeSocket(url, "manual")
            : new FakeSocket(url, behaviour);
        if (typeof behaviour === "object")
          queueMicrotask(() =>
            queueMicrotask(() => {
              ws.emit({ type: "error", value: behaviour.refuseWith });
              ws.close();
            }),
          );
        sockets.push(ws);
        return ws as unknown as WebSocket;
      },
      createPeer: () => {
        const orig = peer.setRemoteDescription.bind(peer);
        peer.setRemoteDescription = async (d) => {
          await orig(d);
          queueMicrotask(() => ["video", "audio"].forEach((k) => peer.emitTrack(k as "video" | "audio")));
        };
        return peer as unknown as RTCPeerConnection;
      },
      timeoutMs: 50,
      stallCheckMs: 10,
      staleMs: 60_000,
      fetchTimeoutMs,
    });
    return { s, sockets };
  }

  it("a public URL goes to the hosted relay with a fresh token", async () => {
    const { s, sockets } = setup(PUBLIC);
    await s.start();
    expect(sockets[0].url).toBe(
      "wss://relay.example/api/ws?src=rtsp%3A%2F%2Frtsp.rtsplink.com%2Flive%2Fpeople&name=hg-r1&token=T",
    );
    expect(s.status()).toBe("live");
    s.stop();
  });

  it("a home-network URL uses the local go2rtc, without a token", async () => {
    const { s, sockets } = setup(PRIVATE);
    await s.start();
    expect(sockets[0].url).toBe("ws://localhost:1984/api/ws?src=rtsp%3A%2F%2F192.168.1.50%2Fstream1&name=hg-r1");
    s.stop();
  });

  it("with no hosted relay configured, a public URL uses the local go2rtc", async () => {
    const { s, sockets } = setup(PUBLIC, { relayUrl: "" });
    await s.start();
    expect(sockets[0].url.startsWith("ws://localhost:1984/api/ws?")).toBe(true);
    s.stop();
  });

  it("signed out: asks to sign in and opens no socket", async () => {
    const { s, sockets } = setup(PUBLIC, { idToken: async () => null });
    await expect(s.start()).rejects.toThrow(RELAY_MESSAGES.signin);
    expect(sockets).toHaveLength(0);
  });

  it.each([
    ["hg:busy", RELAY_MESSAGES.busy],
    ["hg:private", RELAY_MESSAGES.home],
    ["hg:unauthenticated", RELAY_MESSAGES.signin],
    ["hg:bad-src", RELAY_MESSAGES.noanswer],
  ])("the relay's %s refusal reads as a plain message", async (code, message) => {
    const { s } = setup(PUBLIC, {}, { refuseWith: code });
    await expect(s.start()).rejects.toThrow(message);
  });

  it("an unreachable hosted relay says so", async () => {
    const { s } = setup(PUBLIC, {}, "refuse");
    await expect(s.start()).rejects.toThrow(RELAY_MESSAGES.unreachable);
  });

  it("a hosted relay that opens but never answers blames the camera URL", async () => {
    const { s } = setup(PUBLIC, {}, "silent");
    await expect(s.start()).rejects.toThrow(RELAY_MESSAGES.noanswer);
  });

  it("a home-network URL with no local go2rtc gives the home message", async () => {
    const { s } = setup(PRIVATE, {}, "refuse");
    await expect(s.start()).rejects.toThrow(RELAY_MESSAGES.home);
  });

  it("the messages are the spec's copy", () => {
    expect(RELAY_MESSAGES).toEqual({
      home: "This camera is only reachable inside your home network, so the website can't open it. Use a phone as a camera instead.",
      signin: "Sign in to add stream cameras.",
      busy: "The stream relay is busy right now. Try again in a few minutes.",
      unreachable: "Couldn't reach the stream relay. Try again in a minute.",
      noanswer: "The camera didn't answer at this URL. Check it and try again.",
    });
  });
});
