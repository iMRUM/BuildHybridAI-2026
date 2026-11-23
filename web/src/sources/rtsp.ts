import type { Source } from "../rules/model";
import { StreamSource, UnavailableSource } from "./base";
import type { LiveSource, SourceBinding } from "./types";

/** Test seams; everything defaults to the browser's own. */
export type RtspDeps = {
  fetch?: typeof fetch;
  createPeer?: () => RTCPeerConnection;
  createSocket?: (url: string) => WebSocket;
  /** How long to wait for the expected tracks after the answer. */
  timeoutMs?: number;
  /** How often to check that video is still arriving. */
  stallCheckMs?: number;
  /** No new video bytes for this long means the camera is gone. */
  staleMs?: number;
  /** How long to wait for go2rtc to answer the offer (HTTP or WebSocket). */
  fetchTimeoutMs?: number;
};

export const GO2RTC_HINT = "Start it with tools/go2rtc/run.sh";

const ICE_WAIT_MS = 2000;

/** go2rtc's HTTP WebRTC endpoint for a stream configured in its YAML (it looks `src` up by name only). */
export function webrtcUrl(base: string, stream: string): string {
  return `${base.replace(/\/+$/, "")}/api/webrtc?src=${encodeURIComponent(stream)}`;
}

/**
 * go2rtc's WebSocket API for a camera/stream URL. Unlike the HTTP endpoint it creates the stream
 * from `src` on the spot and keeps it in memory under `name`; nothing is written to its config.
 */
export function wsUrl(base: string, src: string, name: string): string {
  const root = base.replace(/\/+$/, "").replace(/^http/, "ws");
  return `${root}/api/ws?src=${encodeURIComponent(src)}&name=${encodeURIComponent(name)}`;
}

type WsMessage = { type: string; value?: string };

function superseded(): DOMException {
  return new DOMException("source stopped while starting", "AbortError");
}

function iceComplete(pc: RTCPeerConnection): Promise<void> {
  if (pc.iceGatheringState === "complete") return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      pc.removeEventListener("icegatheringstatechange", check);
      clearTimeout(timer);
      resolve();
    };
    const check = () => pc.iceGatheringState === "complete" && done();
    const timer = setTimeout(done, ICE_WAIT_MS);
    pc.addEventListener("icegatheringstatechange", check);
  });
}

/** An RTSP camera relayed by a local go2rtc, received over WebRTC. */
class RtspSource extends StreamSource {
  private pc: RTCPeerConnection | null = null;
  private ws: WebSocket | null = null;
  private sink: HTMLAudioElement | null = null;
  private watchdog: ReturnType<typeof setInterval> | null = null;

  constructor(
    doc: Source,
    private readonly base: string,
    private readonly src: string,
    private readonly relayName: string | undefined,
    private readonly deps: RtspDeps,
  ) {
    super(doc);
  }

  protected async open(): Promise<MediaStream> {
    const pc = this.deps.createPeer?.() ?? new RTCPeerConnection();
    this.pc = pc;
    const wantAudio = this.modalities.includes("audio");
    pc.addTransceiver("video", { direction: "recvonly" });
    if (wantAudio) pc.addTransceiver("audio", { direction: "recvonly" });

    const tracks: MediaStreamTrack[] = [];
    const arrived = new Promise<void>((resolve) => {
      pc.addEventListener("track", (e) => {
        const t = (e as RTCTrackEvent).track;
        if (!tracks.some((x) => x.kind === t.kind)) tracks.push(t);
        if (tracks.some((x) => x.kind === "video") && (!wantAudio || tracks.some((x) => x.kind === "audio"))) resolve();
      });
    });

    await pc.setLocalDescription(await pc.createOffer());
    await iceComplete(pc);
    if (this.pc !== pc) {
      pc.close();
      throw superseded();
    }

    let answer: string;
    let markReady = () => {};
    let ws: WebSocket | null = null;
    try {
      if (this.relayName) {
        const got = await this.answerViaSocket(pc, this.relayName, (sock) => (ws = sock));
        answer = got.answer;
        markReady = got.markReady;
      } else answer = await this.answerViaHttp(pc);
    } catch (e) {
      if (this.pc !== pc) {
        pc.close();
        throw superseded();
      }
      throw e;
    }
    // stop() (and perhaps a new start) arrived while go2rtc answered: this open must not touch the new one.
    if (this.pc !== pc) {
      pc.close();
      (ws as WebSocket | null)?.close();
      throw superseded();
    }
    await pc.setRemoteDescription({ type: "answer", sdp: answer });
    markReady();

    const timeoutMs = this.deps.timeoutMs ?? 8000;
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([arrived, new Promise<void>((r) => (timer = setTimeout(r, timeoutMs)))]);
    clearTimeout(timer);
    if (this.pc !== pc) {
      pc.close();
      throw superseded();
    }
    if (!tracks.some((t) => t.kind === "video")) throw new Error(this.relayName ? "no video from go2rtc for this stream URL (check it on the go2rtc page)" : `no video from go2rtc stream "${this.src}"`);

    const endTracks = () => {
      for (const t of tracks) {
        t.stop();
        t.dispatchEvent(new Event("ended"));
      }
    };
    pc.addEventListener("connectionstatechange", () => {
      if (pc.connectionState === "failed" || pc.connectionState === "closed") endTracks();
    });
    this.watchStalls(pc, endTracks);

    const stream = new MediaStream(tracks);
    if (stream.getAudioTracks().length) {
      // Chrome only feeds remote WebRTC audio into Web Audio when a media element also plays it.
      const a = document.createElement("audio");
      Object.assign(a, { muted: true, autoplay: true, srcObject: stream });
      a.style.display = "none";
      document.body.appendChild(a);
      this.sink = a;
    }
    return stream;
  }

  private notRunning(): Error {
    return new Error(`go2rtc is not running at ${this.base}. ${GO2RTC_HINT}`);
  }

  private async answerViaHttp(pc: RTCPeerConnection): Promise<string> {
    const doFetch = this.deps.fetch ?? fetch;
    const abort = new AbortController();
    const fetchTimer = setTimeout(() => abort.abort(), this.deps.fetchTimeoutMs ?? 8000);
    let res: Response;
    try {
      res = await Promise.race([
        doFetch(webrtcUrl(this.base, this.src), {
          method: "POST",
          headers: { "Content-Type": "application/sdp" },
          body: pc.localDescription?.sdp ?? "",
          signal: abort.signal,
        }),
        new Promise<never>((_, reject) => abort.signal.addEventListener("abort", () => reject(new Error("timeout")))),
      ]);
    } catch {
      throw this.notRunning();
    } finally {
      clearTimeout(fetchTimer);
    }
    if (!res.ok) throw new Error(`go2rtc: ${res.status} ${(await res.text()).trim()}`);
    return res.text();
  }

  /**
   * Offer over go2rtc's WebSocket; the socket stays open for the session and trickles candidates.
   * Everything here is local to one open(), so a superseded start cannot touch the next one.
   * `markReady` releases the candidates once the answer is set.
   */
  private answerViaSocket(
    pc: RTCPeerConnection,
    name: string,
    onSocket: (ws: WebSocket) => void,
  ): Promise<{ answer: string; markReady: () => void }> {
    const ws = this.deps.createSocket?.(wsUrl(this.base, this.src, name)) ?? new WebSocket(wsUrl(this.base, this.src, name));
    this.ws = ws; // open() checked this.pc === pc just before, so this socket belongs to the current start
    onSocket(ws);
    let markReady = () => {};
    const ready = new Promise<void>((r) => (markReady = r));
    let opened = false;
    return new Promise((resolve, reject) => {
      let answered = false;
      const fail = (e: Error) => {
        if (answered) return;
        answered = true;
        clearTimeout(timer);
        ws.close();
        reject(e);
      };
      const timer = setTimeout(
        () => fail(opened ? new Error("go2rtc did not answer for this stream URL (check it on the go2rtc page)") : this.notRunning()),
        this.deps.fetchTimeoutMs ?? 8000,
      );
      ws.addEventListener("open", () => (opened = true) && ws.send(JSON.stringify({ type: "webrtc/offer", value: pc.localDescription?.sdp ?? "" })));
      ws.addEventListener("error", () => fail(this.notRunning()));
      ws.addEventListener("close", () => fail(this.notRunning()));
      ws.addEventListener("message", (ev) => {
        let msg: WsMessage;
        try {
          msg = JSON.parse(String((ev as MessageEvent).data)) as WsMessage;
        } catch {
          return;
        }
        if (msg.type === "webrtc/answer" && !answered) {
          answered = true;
          clearTimeout(timer);
          resolve({ answer: msg.value ?? "", markReady });
        } else if (msg.type === "webrtc/candidate" && msg.value) {
          const candidate = msg.value;
          void ready.then(() => pc.addIceCandidate({ candidate, sdpMid: "0" })).catch(() => {});
        } else if (msg.type === "error") fail(new Error(`go2rtc: ${msg.value ?? "error"}`));
      });
    });
  }

  /** go2rtc keeps the link up when the camera drops, so watch the bytes, not the connection. */
  private watchStalls(pc: RTCPeerConnection, onStall: () => void): void {
    const staleMs = this.deps.staleMs ?? 10_000;
    let lastBytes = -1;
    let lastChange = Date.now();
    this.watchdog = setInterval(() => {
      void pc.getStats().then((stats) => {
        let bytes = 0;
        stats.forEach((r: { type?: string; kind?: string; bytesReceived?: number }) => {
          if (r.type === "inbound-rtp" && r.kind === "video") bytes += r.bytesReceived ?? 0;
        });
        const now = Date.now();
        if (bytes !== lastBytes) {
          lastBytes = bytes;
          lastChange = now;
        } else if (now - lastChange >= staleMs && this.watchdog) {
          clearInterval(this.watchdog);
          this.watchdog = null;
          onStall();
        }
      }, () => {});
    }, this.deps.stallCheckMs ?? 2000);
  }

  protected override close(): void {
    if (this.watchdog) clearInterval(this.watchdog);
    this.watchdog = null;
    this.pc?.close();
    this.pc = null;
    this.ws?.close();
    this.ws = null;
    this.sink?.remove();
    this.sink = null;
  }
}

export function createRtspSource(doc: Source, binding: SourceBinding | undefined, deps: RtspDeps = {}): LiveSource {
  const url = binding?.go2rtcUrl?.trim();
  const streamUrl = binding?.streamUrl?.trim();
  const stream = binding?.go2rtcStream?.trim();
  if (!url || (!streamUrl && !stream)) return new UnavailableSource(doc, "set up this RTSP camera on this hub");
  return streamUrl ? new RtspSource(doc, url, streamUrl, `hg-${doc.id}`, deps) : new RtspSource(doc, url, stream!, undefined, deps);
}
