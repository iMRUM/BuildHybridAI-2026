import type { Source, SourceKind } from "../rules/model";
import type { LiveSource, LiveSourceStatus } from "./types";

/** Status bookkeeping and start/stop plumbing shared by stream-backed sources. */
export abstract class StreamSource implements LiveSource {
  readonly id: string;
  readonly name: string;
  readonly room: string;
  readonly kind: SourceKind;
  readonly modalities: ("video" | "audio")[];
  private _status: LiveSourceStatus;
  private listeners = new Set<(s: LiveSourceStatus, err?: string) => void>();
  private stream: MediaStream | null = null;
  private starting: Promise<MediaStream> | null = null;

  constructor(doc: Source, initial: LiveSourceStatus = "idle") {
    this.id = doc.id;
    this.name = doc.name;
    this.room = doc.room;
    this.kind = doc.kind;
    this.modalities = doc.modalities;
    this._status = initial;
  }

  /** Open the underlying media. Called once per start. */
  protected abstract open(): Promise<MediaStream>;
  /** Release whatever `open` created besides the tracks. */
  protected close(): void {}

  status(): LiveSourceStatus {
    return this._status;
  }

  onStatus(cb: (s: LiveSourceStatus, err?: string) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  protected setStatus(s: LiveSourceStatus, err?: string): void {
    this._status = s;
    for (const cb of this.listeners) cb(s, err);
  }

  start(): Promise<MediaStream> {
    if (this.stream && this._status === "live") return Promise.resolve(this.stream);
    if (this.starting) return this.starting;
    this.setStatus("starting");
    this.starting = this.open().then(
      (stream) => {
        this.stream = stream;
        this.starting = null;
        for (const t of stream.getTracks()) t.addEventListener("ended", () => this.onTrackEnded(), { once: true });
        this.setStatus("live");
        return stream;
      },
      (e: unknown) => {
        this.starting = null;
        this.setStatus("error", e instanceof Error ? e.message : String(e));
        throw e;
      },
    );
    return this.starting;
  }

  stop(): void {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.close();
    if (this._status === "live" || this._status === "starting" || this._status === "ended") this.setStatus("idle");
  }

  private onTrackEnded(): void {
    if (this._status !== "live") return;
    this.setStatus("ended");
  }
}

/** A source this hub cannot open (no binding here, or a kind with no factory yet). */
export class UnavailableSource extends StreamSource {
  constructor(
    doc: Source,
    private readonly reason = "not on this device",
  ) {
    super(doc, "needs-input");
  }

  override start(): Promise<MediaStream> {
    return Promise.reject(new Error(this.reason));
  }

  protected open(): Promise<MediaStream> {
    return Promise.reject(new Error(this.reason));
  }

  override stop(): void {}
}
