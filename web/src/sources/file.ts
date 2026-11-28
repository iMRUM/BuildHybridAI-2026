import type { Source } from "../rules/model";
import { StreamSource, UnavailableSource } from "./base";
import type { LiveSource, SourceBinding } from "./types";
import { demoClipUrl } from "../demo/catalog";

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

  constructor(
    doc: Source,
    private readonly url: string,
  ) {
    super(doc);
  }

  protected async open(): Promise<MediaStream> {
    const v = document.createElement("video");
    Object.assign(v, { src: this.url, loop: true, muted: true, playsInline: true, crossOrigin: "anonymous" });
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

  protected override close(): void {
    this.video?.pause();
    this.video?.remove();
    this.video = null;
    void this.ctx?.close();
    this.ctx = null;
  }
}

export function createFileSource(doc: Source, binding: SourceBinding | undefined): LiveSource {
  const url = pickedFiles.get(doc.id) ?? binding?.fileUrl ?? demoClipUrl(doc.id);
  if (!url) return new UnavailableSource(doc, "pick the video file again");
  return new FileSource(doc, url);
}
