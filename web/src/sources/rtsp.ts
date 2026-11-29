import type { Source } from "../rules/model";
import { StreamSource, UnavailableSource } from "./base";
import { isPrivateStreamHost } from "./streamUrl";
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
  /** The hosted relay's https origin (P86); "" means none. Default: hostedRelay.ts. */
  relayUrl?: string;
  /** A fresh Firebase ID token, or null when signed out. Default: hostedRelay.ts. */
  idToken?: () => Promise<string | null>;
};

export const GO2RTC_HINT = "Start it with tools/go2rtc/run.sh";

/** What a stream-URL tile says when it cannot play (P86 spec §4.3). */
export const RELAY_MESSAGES = {
  home: "This camera is only reachable inside your home network, so the website can't open it. Use a phone as a camera instead.",
  signin: "Sign in to add stream cameras.",
  busy: "The stream relay is busy right now. Try again in a few minutes.",
  unreachable: "Couldn't reach the stream relay. Try again in a minute.",
  noanswer: "The camera didn't answer at this URL. Check it and try again.",
} as const;

/** The hosted relay's refusal codes (tools/go2rtc/guard.py hosted mode) as tile messages. */
const RELAY_CODES: Record<string, string> = {
  "hg:busy": RELAY_MESSAGES.busy,
  "hg:private": RELAY_MESSAGES.home,
  "hg:unauthenticated": RELAY_MESSAGES.signin,
  "hg:bad-src": RELAY_MESSAGES.noanswer,
};

/** Where a stream-URL source signals, and what each failure says. */
type SocketRoute = {
  url: string;
  refused: () => Error;
  silent: () => Error;
  failed: (value: string | undefined) => Error;
};

const ICE_WAIT_MS = 2000;

/** go2rtc's HTTP WebRTC endpoint for a stream configured in its YAML (it looks `src` up by name only). */
export function webrtcUrl(base: string, stream: string): string {
  return `${base.replace(/\/+$/, "")}/api/webrtc?src=${encodeURIComponent(stream)}`;
}

/**
 * go2rtc's WebSocket API for a camera/stream URL. Unlike the HTTP endpoint it creates the stream
 * from `src` on the spot and keeps it in memory under `name`; nothing is written to its config.
 */
export function wsUrl(base: string, src: string, name: string, token?: string): string {
  const root = base.replace(/\/+$/, "").replace(/^http/, "ws");
  const auth = token ? `&token=${encodeURIComponent(token)}` : "";
  return `${root}/api/ws?src=${encodeURIComponent(src)}&name=${encodeURIComponent(name)}${auth}`;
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
        const route = await this.socketRoute(this.relayName);
        if (this.pc !== pc) throw superseded();
        const got = await this.answerViaSocket(pc, route, (sock) => (ws = sock));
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

  /**
   * Home-network URLs go to the local go2rtc; public ones to the hosted relay with a fresh token,
   * or to the local go2rtc when no hosted relay is configured (local dev). P86 spec §4.3.
   */
  private async socketRoute(name: string): Promise<SocketRoute> {
    const relayError = (value: string | undefined) => new Error(`go2rtc: ${value ?? "error"}`);
    if (isPrivateStreamHost(this.src)) {
      return {
        url: wsUrl(this.base, this.src, name),
        refused: () => new Error(RELAY_MESSAGES.home),
        silent: () => new Error(RELAY_MESSAGES.noanswer),
        failed: relayError,
      };
    }
    let { relayUrl, idToken } = this.deps;
    if (relayUrl === undefined || idToken === undefined) {
      const hosted = await import("./hostedRelay");
      relayUrl ??= hosted.STREAM_RELAY_URL;
      idToken ??= hosted.currentIdToken;
    }
    if (!relayUrl) {
      return { url: wsUrl(this.base, this.src, name), refused: () => this.notRunning(), silent: () => new Error(RELAY_MESSAGES.noanswer), failed: relayError };
    }
    const token = await idToken();
    if (!token) throw new Error(RELAY_MESSAGES.signin);
    return {
      url: wsUrl(relayUrl, this.src, name, token),
      refused: () => new Error(RELAY_MESSAGES.unreachable),
      silent: () => new Error(RELAY_MESSAGES.noanswer),
      failed: (value) => new Error((value && RELAY_CODES[value]) || RELAY_MESSAGES.noanswer),
    };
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
    route: SocketRoute,
    onSocket: (ws: WebSocket) => void,
  ): Promise<{ answer: string; markReady: () => void }> {
    const ws = this.deps.createSocket?.(route.url) ?? new WebSocket(route.url);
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
        () => fail(opened ? route.silent() : route.refused()),
        this.deps.fetchTimeoutMs ?? 8000,
      );
      ws.addEventListener("open", () => (opened = true) && ws.send(JSON.stringify({ type: "webrtc/offer", value: pc.localDescription?.sdp ?? "" })));
      // Closed after opening with no answer and no error message: the camera side gave up.
      ws.addEventListener("error", () => fail(opened ? route.silent() : route.refused()));
      ws.addEventListener("close", () => fail(opened ? route.silent() : route.refused()));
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
        } else if (msg.type === "error") fail(route.failed(msg.value));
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
