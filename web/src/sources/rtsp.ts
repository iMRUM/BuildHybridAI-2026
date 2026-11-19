import type { Source } from "../rules/model";
import { StreamSource, UnavailableSource } from "./base";
import type { LiveSource, SourceBinding } from "./types";

/** Test seams; everything defaults to the browser's own. */
export type RtspDeps = {
  fetch?: typeof fetch;
  createPeer?: () => RTCPeerConnection;
  /** How long to wait for the expected tracks after the answer. */
  timeoutMs?: number;
};

const ICE_WAIT_MS = 2000;

/** go2rtc's WebRTC endpoint for one stream. */
export function webrtcUrl(base: string, stream: string): string {
  return `${base.replace(/\/+$/, "")}/api/webrtc?src=${encodeURIComponent(stream)}`;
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
  private sink: HTMLAudioElement | null = null;

  constructor(
    doc: Source,
    private readonly base: string,
    private readonly streamName: string,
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

    const doFetch = this.deps.fetch ?? fetch;
    let res: Response;
    try {
      res = await doFetch(webrtcUrl(this.base, this.streamName), {
        method: "POST",
        headers: { "Content-Type": "application/sdp" },
        body: pc.localDescription?.sdp ?? "",
      });
    } catch {
      throw new Error(`go2rtc not reachable at ${this.base}`);
    }
    if (!res.ok) throw new Error(`go2rtc: ${res.status} ${(await res.text()).trim()}`);
    await pc.setRemoteDescription({ type: "answer", sdp: await res.text() });

    const timeoutMs = this.deps.timeoutMs ?? 8000;
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([arrived, new Promise<void>((r) => (timer = setTimeout(r, timeoutMs)))]);
    clearTimeout(timer);
    if (!tracks.some((t) => t.kind === "video")) throw new Error(`no video from go2rtc stream "${this.streamName}"`);

    pc.addEventListener("connectionstatechange", () => {
      if (pc.connectionState !== "failed" && pc.connectionState !== "closed") return;
      for (const t of tracks) {
        t.stop();
        t.dispatchEvent(new Event("ended"));
      }
    });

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

  protected override close(): void {
    this.pc?.close();
    this.pc = null;
    this.sink?.remove();
    this.sink = null;
  }
}

export function createRtspSource(doc: Source, binding: SourceBinding | undefined, deps: RtspDeps = {}): LiveSource {
  const url = binding?.go2rtcUrl?.trim();
  const stream = binding?.go2rtcStream?.trim();
  if (!url || !stream) return new UnavailableSource(doc, "set up this RTSP camera on this hub");
  return new RtspSource(doc, url, stream, deps);
}
