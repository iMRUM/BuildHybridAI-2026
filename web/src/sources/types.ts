import type { Source, SourceKind } from "../rules/model";

export type LiveSourceStatus = "idle" | "starting" | "live" | "needs-input" | "error" | "ended";

/**
 * A named, room-tagged media stream. Every kind (local device, video file,
 * WebRTC peer in P11, RTSP via go2rtc in P17) implements this; the trigger
 * layer only ever sees the stream.
 */
export interface LiveSource {
  readonly id: string; // Firestore source doc id
  readonly name: string;
  readonly room: string;
  readonly kind: SourceKind;
  readonly modalities: ("video" | "audio")[];
  status(): LiveSourceStatus;
  /** Idempotent; resolves with the live stream. */
  start(): Promise<MediaStream>;
  /** Releases tracks and elements. */
  stop(): void;
  onStatus(cb: (s: LiveSourceStatus, err?: string) => void): () => void;
}

/** What links a source doc to something on this hub (browser-local, never in Firestore). */
export type SourceBinding = { videoDeviceId?: string; audioDeviceId?: string; fileUrl?: string; fileName?: string; go2rtcUrl?: string; go2rtcStream?: string; streamUrl?: string };

export type LiveSourceFactory = (doc: Source, binding: SourceBinding | undefined) => LiveSource;
