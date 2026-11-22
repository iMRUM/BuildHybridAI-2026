import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Source } from "../rules/model";
import { createRtspSource, webrtcUrl } from "./rtsp";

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
  opts: { fetch?: typeof fetch; tracks?: ("video" | "audio")[]; timeoutMs?: number; doc?: Source; staleMs?: number } = {},
) {
  const peer = new FakePeer();
  const fetchFn =
    opts.fetch ?? (vi.fn(async () => new Response("ANSWER-SDP", { status: 201 })) as unknown as typeof fetch);
  const s = createRtspSource(opts.doc ?? AV, binding, {
    fetch: fetchFn,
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

describe("RtspSource", () => {
  it("posts the offer to go2rtc and goes live with the received tracks", async () => {
    const { s, peer, fetchFn } = setup();
    const stream = await s.start();
    expect(fetchFn).toHaveBeenCalledWith("http://localhost:1984/api/webrtc?src=fakecam", {
      method: "POST",
      headers: { "Content-Type": "application/sdp" },
      body: "OFFER-SDP",
    });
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

  it("says go2rtc is not reachable when the request fails", async () => {
    const { s, peer } = setup({ fetch: vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))) as unknown as typeof fetch });
    await expect(s.start()).rejects.toThrow(/go2rtc not reachable at http:\/\/localhost:1984/);
    expect(s.status()).toBe("error");
    expect(peer.closed).toBe(true);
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
    for (const b of [undefined, { go2rtcUrl: "http://localhost:1984" }]) {
      const s = createRtspSource(AV, b);
      expect(s.status()).toBe("needs-input");
      await expect(s.start()).rejects.toThrow(/set up this RTSP camera on this hub/);
    }
  });
});
