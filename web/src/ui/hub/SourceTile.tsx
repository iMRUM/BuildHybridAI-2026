import { useEffect, useRef, useState } from "react";
import type { Severity } from "../../rules/model";
import { isWebRtcSource, type WebRtcSource } from "../../sources/webrtc";
import { joinOrigin, joinUrl } from "../../sources/webrtc/pairing";
import { ago } from "./format";
import { PairPhoneQr } from "./PairPhoneQr";
import type { MintSignInCode } from "./useSignInCode";
import type { HubSourceView } from "./useHubSources";
import type { TileVerdict } from "./verdict";
import { whereBadge } from "./where";
import { FilmIcon, MicIcon, NetCamIcon, PhoneIcon, WebcamIcon } from "./icons";

type Props = {
  view: HubSourceView;
  verdict: TileVerdict;
  alert: Severity | null;
  /** The one tile that just checked a frame on the laptop: it breathes (brief §5). Never an alarming tile. */
  awake?: boolean;
  onRetry(): void;
  onPickFile(f: File): void;
  onRemove(): void;
  now?: number;
  /** Household id and origin (default joinOrigin()) for the phone's join link (Show QR). */
  hid?: string;
  origin?: string;
  toDataUrl?: (text: string) => Promise<string>;
  /** P54: the QR's sign-in code minter (tests pass null). */
  mintCode?: MintSignInCode | null;
};

const PHONE_RECONNECT_MS = 30_000;

/** What a phone tile says while no video is flowing; null for anything but a waiting phone. */
export function phoneStatusText(v: HubSourceView, now: number): string | null {
  const s = v.source;
  if (!isWebRtcSource(s) || v.status === "live") return null;
  if (!s.everLive()) return "Waiting for phone";
  const since = s.waitingSince();
  return since === null || now - since < PHONE_RECONNECT_MS ? "Reconnecting…" : "Phone disconnected";
}

const KIND_ICON = { local: WebcamIcon, file: FilmIcon, webrtc: PhoneIcon, rtsp: NetCamIcon } as const;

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

function Body({ view: v, onRetry, onPickFile, now }: Pick<Props, "view" | "onRetry" | "onPickFile"> & { now: number }) {
  const audioOnly = !v.source.modalities.includes("video");
  switch (v.status) {
    case "live":
      return audioOnly ? (
        <div className="tile-media tile-audio">
          <MicIcon className="tile-audio-icon" />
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
      // The hub restarts a phone by itself, so there is nothing for the user to press.
      if (isWebRtcSource(v.source)) {
        return (
          <div className="tile-media tile-state">
            <p className="muted">{phoneStatusText(v, now)}</p>
          </div>
        );
      }
      return (
        <div className="tile-media tile-state">
          <p>{endedText(v)}</p>
          <button onClick={onRetry}>Reconnect</button>
        </div>
      );
    default:
      return (
        <div className="tile-media tile-state">
          <p className="muted">{v.error ? "Not running" : (phoneStatusText(v, now) ?? "Connecting…")}</p>
        </div>
      );
  }
}

function PingButton({ source }: { source: WebRtcSource }) {
  const [rtt, setRtt] = useState<number | null>(() => source.lastRttMs());
  const [failed, setFailed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ping = () => {
    setBusy(true);
    setFailed(null);
    source
      .ping()
      .then(setRtt, (e: unknown) => setFailed(e instanceof Error ? e.message : String(e)))
      .finally(() => setBusy(false));
  };
  return (
    <>
      {failed ? <span className="error">{`Ping failed: ${failed}`}</span> : rtt !== null && <span className="muted">{`Ping ${Math.round(rtt)} ms`}</span>}
      <button onClick={ping} disabled={busy}>
        Ping
      </button>
    </>
  );
}

export function SourceTile({ view, verdict, alert, awake = false, onRetry, onPickFile, onRemove, now = Date.now(), hid, origin, toDataUrl, mintCode }: Props) {
  const [confirming, setConfirming] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const s = view.source;
  const Icon = KIND_ICON[s.kind];
  const badge = verdict.badge ? whereBadge(verdict.badge) : null;
  const cls = ["tile", alert && `alert-${alert}`, alert === "critical" && "alarm-pulse", awake && alert !== "critical" && "awake"];
  return (
    <article className={cls.filter(Boolean).join(" ")} aria-label={`${s.name}, ${s.room}`}>
      <Body view={view} onRetry={onRetry} onPickFile={onPickFile} now={now} />
      <div className="tile-info">
        <div className="tile-title">
          <Icon className="tile-kind" />
          <span className="tile-room">{s.room}</span>
          <span className="tile-name muted">{s.name}</span>
          <span className="spacer" />
          {badge && (
            <span className={`badge where-badge where-${badge.where}`} title={badge.title}>
              {badge.label}
            </span>
          )}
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
        {showQr && hid && <PairPhoneQr url={joinUrl(origin ?? joinOrigin(), { hid, sourceId: s.id })} toDataUrl={toDataUrl} {...(mintCode !== undefined && { mintCode })} />}
        <div className="tile-actions">
          {isWebRtcSource(s) && view.status === "live" && <PingButton source={s} />}
          {isWebRtcSource(s) && hid && (
            <button className="link" onClick={() => setShowQr((x) => !x)}>
              {showQr ? "Hide QR" : "Show QR"}
            </button>
          )}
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
