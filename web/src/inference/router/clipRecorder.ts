// Escalation clips (P26): records ~5 s of a source once an escalate rule matches,
// so a confirmed escalate event can upload what happened. Nothing records while idle;
// an unclaimed recording is forgotten after CLIP_KEEP_MS and never leaves the hub.
import type { LiveSource } from "../../sources/types";

export const CLIP_MS = 5000;
export const CLIP_KEEP_MS = 30_000;
const VIDEO_BITS_PER_SECOND = 1_000_000;
const MIME_TYPES = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];

export type RecorderLike = {
  start(timesliceMs?: number): void;
  stop(): void;
  state: string;
  ondataavailable: ((e: { data: Blob }) => void) | null;
  onstop: (() => void) | null;
  onerror: ((e: unknown) => void) | null;
};

export type ClipRecorder = {
  /** Starts recording the source unless an unclaimed recording of it is still running. Never throws. */
  start(source: LiveSource, at: number): void;
  /** The source's current recording, once: resolves when it ends; null if none, already claimed, or failed. */
  claim(sourceId: string): Promise<Blob | null>;
  /** Stops live recordings and forgets them all. */
  stop(): void;
};

type Rec = {
  startedAt: number;
  blob: Promise<Blob | null>;
  claimed: boolean;
  recorder: RecorderLike | null;
  timers: unknown[];
};

function browserRecorder(stream: MediaStream): RecorderLike {
  const mimeType = MIME_TYPES.find((t) => MediaRecorder.isTypeSupported(t));
  return new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), videoBitsPerSecond: VIDEO_BITS_PER_SECOND }) as unknown as RecorderLike;
}

export function createClipRecorder(
  opts: {
    createRecorder?: (stream: MediaStream) => RecorderLike;
    now?: () => number;
    setTimer?: typeof setTimeout;
    clearTimer?: typeof clearTimeout;
  } = {},
): ClipRecorder {
  const createRecorder = opts.createRecorder ?? browserRecorder;
  const setTimer = opts.setTimer ?? setTimeout;
  const clearTimer = opts.clearTimer ?? clearTimeout;
  const recs = new Map<string, Rec>();
  let stopped = false;

  function record(rec: Rec, source: LiveSource): Promise<Blob | null> {
    return new Promise((resolve) => {
      void (async () => {
        const stream = await source.start();
        if (stopped || stream.getVideoTracks().length === 0) return resolve(null);
        const r = createRecorder(stream);
        rec.recorder = r;
        const chunks: Blob[] = [];
        r.ondataavailable = (e) => {
          if (e.data.size > 0) chunks.push(e.data);
        };
        r.onstop = () => resolve(chunks.length > 0 ? new Blob(chunks, { type: "video/webm" }) : null);
        r.onerror = () => {
          resolve(null);
          if (r.state !== "inactive") r.stop();
        };
        r.start(1000);
        rec.timers.push(setTimer(() => r.state !== "inactive" && r.stop(), CLIP_MS));
      })().catch(() => resolve(null));
    });
  }

  return {
    start(source, at) {
      if (stopped) return;
      const id = source.id;
      const existing = recs.get(id);
      // Reuse only a recording still in progress: a finished one shows an earlier moment.
      if (existing && !existing.claimed && at - existing.startedAt < CLIP_MS) return;
      const rec: Rec = { startedAt: at, blob: Promise.resolve(null), claimed: false, recorder: null, timers: [] };
      rec.blob = record(rec, source);
      rec.timers.push(setTimer(() => recs.get(id) === rec && recs.delete(id), CLIP_KEEP_MS));
      recs.set(id, rec);
    },
    claim(sourceId) {
      const rec = recs.get(sourceId);
      if (!rec || rec.claimed) return Promise.resolve(null);
      rec.claimed = true;
      return rec.blob;
    },
    stop() {
      stopped = true;
      for (const rec of recs.values()) {
        rec.timers.forEach((t) => clearTimer(t as ReturnType<typeof setTimeout>));
        if (rec.recorder && rec.recorder.state !== "inactive") rec.recorder.stop();
      }
      recs.clear();
    },
  };
}
