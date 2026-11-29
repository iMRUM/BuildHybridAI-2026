import type { Source } from "../rules/model";
import { StreamSource, UnavailableSource } from "./base";
import type { LiveSource, SourceBinding } from "./types";
import { isDemoSource } from "../demo/catalog";
import { advance, clipsFor, demoClipUrl } from "../demo/clips";

/** P87: a demo clip plays at least this long (short ones loop) before the camera moves on to its next clip. */
export const MIN_CLIP_MS = 20_000;

/** P84: a demo camera whose generated clips are not published (or not loaded) yet. */
export const NO_DEMO_CLIP = "Clips are still being generated";

/** Files picked this session (object URLs do not survive a reload). */
const pickedFiles = new Map<string, string>();

export function setFileSourceInput(id: string, file: File): string {
  const old = pickedFiles.get(id);
  if (old) URL.revokeObjectURL(old);
  const url = URL.createObjectURL(file);
  pickedFiles.set(id, url);
  return url;
}

/** A looping video file played as a camera (and mic): demos, and fire you cannot light indoors. */
class FileSource extends StreamSource {
  private video: HTMLVideoElement | null = null;
  private ctx: AudioContext | null = null;

  /** A fixed URL, or (demo cameras, P84) a lookup re-read at every start so shuffle + restart plays the new clip. */
  constructor(
    doc: Source,
    private readonly url: string | (() => string | undefined),
  ) {
    super(doc);
  }

  protected async open(): Promise<MediaStream> {
    const src = typeof this.url === "function" ? this.url() : this.url;
    if (!src) throw new Error(NO_DEMO_CLIP);
    const v = document.createElement("video");
    Object.assign(v, { src, loop: true, muted: true, playsInline: true, crossOrigin: "anonymous" });
    // Every demo camera: its published clips may arrive after it started (the manifest loads with the hub).
    if (typeof this.url === "function") this.advanceWhenDone(v);
    v.style.display = "none";
    document.body.appendChild(v);
    this.video = v;
    await v.play();
    const capture = (v as HTMLVideoElement & { captureStream(): MediaStream }).captureStream();
    const tracks = capture.getVideoTracks();
    if (this.modalities.includes("audio")) {
      // captureStream audio is unreliable while muted; route the element through Web Audio instead,
      // without connecting it to the speakers.
      const ctx = new AudioContext();
      this.ctx = ctx;
      const dest = ctx.createMediaStreamDestination();
      ctx.createMediaElementSource(v).connect(dest);
      v.muted = false; // the element's own output now goes only to `dest`
      tracks.push(...dest.stream.getAudioTracks());
    }
    return new MediaStream(tracks);
  }

  /**
   * P87: a demo camera with several clips plays each for at least MIN_CLIP_MS, then picks the next one; the
   * camera's DemoShuffle hears the change and restarts it (a src swap would freeze the captured track).
   * The element keeps looping: in Chrome a video that reaches its end ends its captured track, so the end of
   * a clip is seen as time jumping back on a loop, never as `ended`.
   */
  private advanceWhenDone(v: HTMLVideoElement): void {
    const startedAt = Date.now();
    let last = 0;
    let done = false;
    v.addEventListener("timeupdate", () => {
      const t = v.currentTime;
      const looped = t + 0.5 < last;
      last = t;
      if (looped && !done && Date.now() - startedAt >= MIN_CLIP_MS && clipsFor(this.id).length > 1) {
        done = true;
        advance(this.id);
      }
    });
  }

  protected override close(): void {
    this.video?.pause();
    this.video?.remove();
    this.video = null;
    void this.ctx?.close();
    this.ctx = null;
  }
}

export function createFileSource(doc: Source, binding: SourceBinding | undefined): LiveSource {
  const url = pickedFiles.get(doc.id) ?? binding?.fileUrl;
  if (url) return new FileSource(doc, url);
  if (isDemoSource(doc.id)) return new FileSource(doc, () => demoClipUrl(doc.id));
  return new UnavailableSource(doc, "pick the video file again");
}
