import { useEffect, useRef, useState } from "react";
import type { Severity } from "../../rules/model";
import { ago } from "./format";
import type { HubSourceView } from "./useHubSources";
import type { TileVerdict } from "./verdict";

type Props = {
  view: HubSourceView;
  verdict: TileVerdict;
  alert: Severity | null;
  onRetry(): void;
  onPickFile(f: File): void;
  onRemove(): void;
  now?: number;
};

const KIND_ICON = { local: "📷", file: "🎞", webrtc: "📱", rtsp: "📹" } as const;

function Preview({ stream }: { stream: MediaStream | null }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream;
  }, [stream]);
  return <video ref={ref} className="tile-video" muted autoPlay playsInline />;
}

function endedText(v: HubSourceView): string {
  if (v.source.kind === "file") return "Video ended";
  if (!v.source.modalities.includes("video")) return "Microphone disconnected";
  return "Camera disconnected";
}

function Body({ view: v, onRetry, onPickFile }: Pick<Props, "view" | "onRetry" | "onPickFile">) {
  const audioOnly = !v.source.modalities.includes("video");
  switch (v.status) {
    case "live":
      return audioOnly ? (
        <div className="tile-media tile-audio">
          <span aria-hidden="true">🎙</span>
          <meter min={-80} max={0} value={v.level ?? -80} aria-label="Sound level" />
        </div>
      ) : (
        <div className="tile-media">
          <Preview stream={v.stream} />
        </div>
      );
    case "needs-input":
      return v.source.kind === "file" ? (
        <div className="tile-media tile-state">
          <p>Pick the video file again to resume</p>
          <label className="button">
            Pick file
            <input
              type="file"
              accept="video/*"
              aria-label="Pick file"
              hidden
              onChange={(e) => e.target.files?.[0] && onPickFile(e.target.files[0])}
            />
          </label>
        </div>
      ) : (
        <div className="tile-media tile-state">
          <p>This source isn't set up on this laptop</p>
        </div>
      );
    case "error":
      return (
        <div className="tile-media tile-state">
          <p className="error">{v.error ?? "Something went wrong"}</p>
          <button onClick={onRetry}>Retry</button>
        </div>
      );
    case "ended":
      return (
        <div className="tile-media tile-state">
          <p>{endedText(v)}</p>
          <button onClick={onRetry}>Reconnect</button>
        </div>
      );
    default:
      return (
        <div className="tile-media tile-state">
          <p className="muted">{v.error ? "Not running" : "Connecting…"}</p>
        </div>
      );
  }
}

export function SourceTile({ view, verdict, alert, onRetry, onPickFile, onRemove, now = Date.now() }: Props) {
  const [confirming, setConfirming] = useState(false);
  const s = view.source;
  return (
    <article className={`tile${alert ? ` alert-${alert}` : ""}`} aria-label={`${s.name}, ${s.room}`}>
      <Body view={view} onRetry={onRetry} onPickFile={onPickFile} />
      <div className="tile-info">
        <div className="tile-title">
          <span aria-hidden="true">{KIND_ICON[s.kind]}</span>
          <strong>{s.name}</strong>
          <span className="muted">{s.room}</span>
          <span className="spacer" />
          {verdict.badge && <span className={`badge badge-${verdict.badge.startsWith("on-device") ? "device" : "cloud"}`}>{verdict.badge}</span>}
        </div>
        <div className={`tile-verdict tone-${verdict.tone}`}>
          <span>{verdict.text}</span>
          {verdict.at !== null && <span className="muted"> · {ago(verdict.at, now)}</span>}
        </div>
        {verdict.lastCheckFailed && <div className="muted small">last check failed</div>}
        {view.error && view.status !== "error" && (
          // The pipeline failed while the source itself is fine (or idle): checks have stopped.
          <div className="tile-checks-stopped small">
            <span className="error">{`Checks stopped: ${view.error}`}</span> <button onClick={onRetry}>Retry</button>
          </div>
        )}
        <div className="tile-actions">
          {confirming ? (
            <>
              <span>Remove this source?</span>
              <button onClick={onRemove}>Yes</button>
              <button onClick={() => setConfirming(false)}>No</button>
            </>
          ) : (
            <button className="link" onClick={() => setConfirming(true)}>
              Remove
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
