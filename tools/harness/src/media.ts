// Loads harness clips in the browser: frames from video or image files, audio as base64.
import type { AudioClip, Frame } from "../../../web/src/inference/cloud/types";
import type { FrameSpec } from "./manifest";

const LONG_SIDE = 640;
const JPEG_QUALITY = 0.8;

/** Files are served by the dev server's /repo middleware (vite.config.ts). */
export const repoUrl = (file: string) => `/repo/${file.split("/").map(encodeURIComponent).join("/")}`;

function base64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function toJpeg(src: CanvasImageSource, w: number, h: number): string {
  const scale = Math.min(1, LONG_SIDE / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  canvas.getContext("2d")!.drawImage(src, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", JPEG_QUALITY).split(",")[1];
}

function once(el: HTMLMediaElement | HTMLImageElement, ok: string): Promise<void> {
  return new Promise((resolve, reject) => {
    el.addEventListener(ok, () => resolve(), { once: true });
    el.addEventListener("error", () => reject(new Error(`could not load ${(el as HTMLImageElement).src}`)), { once: true });
  });
}

// Chrome sometimes never fires "seeked" (seen 2026-11-21 on a looped still-image clip, which hung a
// 174-call run). Wait up to SEEK_TIMEOUT_MS, nudge the time and retry, then fail the clip loudly.
const SEEK_TIMEOUT_MS = 4000;
async function seekTo(video: HTMLVideoElement, t: number, file: string): Promise<void> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const seeked = once(video, "seeked").then(() => true);
    video.currentTime = t + attempt * 0.001;
    const ok = await Promise.race([seeked, new Promise<boolean>((r) => setTimeout(() => r(false), SEEK_TIMEOUT_MS))]);
    if (ok) return;
  }
  throw new Error(`${file}: video seek to ${t.toFixed(2)} s never finished`);
}

async function blobUrl(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return URL.createObjectURL(await res.blob());
}

export async function extractFrames(file: string, spec: FrameSpec | undefined): Promise<Frame[]> {
  const src = await blobUrl(repoUrl(file));
  try {
    if (/\.(jpe?g|png)$/i.test(file)) {
      const img = new Image();
      const loaded = once(img, "load");
      img.src = src;
      await loaded;
      return [{ mimeType: "image/jpeg", data: toJpeg(img, img.naturalWidth, img.naturalHeight), atMs: 0 }];
    }
    if (!spec) throw new Error(`${file}: video needs a frames spec`);
    const video = document.createElement("video");
    video.muted = true;
    video.preload = "auto";
    const meta = once(video, "loadeddata");
    video.src = src;
    const loaded = await Promise.race([meta.then(() => true), new Promise<boolean>((r) => setTimeout(() => r(false), 3 * SEEK_TIMEOUT_MS))]);
    if (!loaded) throw new Error(`${file}: video never loaded`);
    const frames: Frame[] = [];
    for (let i = 0; i < spec.count; i++) {
      const at = spec.startSec + (i * spec.spacingMs) / 1000;
      await seekTo(video, Math.min(at, Math.max(0, video.duration - 0.05)), file);
      frames.push({ mimeType: "image/jpeg", data: toJpeg(video, video.videoWidth, video.videoHeight), atMs: Math.round(at * 1000) });
    }
    video.removeAttribute("src");
    video.load(); // release the media player; Chrome caps how many a page may hold
    return frames;
  } finally {
    URL.revokeObjectURL(src);
  }
}

const AUDIO_TYPES: Record<string, string> = { mp3: "audio/mpeg", wav: "audio/wav", webm: "audio/webm", ogg: "audio/ogg", flac: "audio/flac", m4a: "audio/m4a" };

export async function loadAudio(file: string): Promise<AudioClip> {
  const ext = file.slice(file.lastIndexOf(".") + 1).toLowerCase();
  const mimeType = AUDIO_TYPES[ext];
  if (!mimeType) throw new Error(`${file}: unsupported audio type`);
  const res = await fetch(repoUrl(file));
  if (!res.ok) throw new Error(`${file}: HTTP ${res.status}`);
  const buf = await res.arrayBuffer();
  // decodeAudioData needs no media element: <audio> "loadedmetadata" sometimes never fired and hung
  // a run (2026-11-21).
  const decoded = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(buf.slice(0));
  return { mimeType, data: base64(buf), durationMs: Math.round(decoded.duration * 1000) };
}
