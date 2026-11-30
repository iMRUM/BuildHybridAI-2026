import { Menu, MenuItem } from "../shell/Menu";
import { Fragment, useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import type { AckKind, Severity } from "../../rules/model";
import { isWebRtcSource, type WebRtcSource } from "../../sources/webrtc";
import { joinOrigin, joinUrl } from "../../sources/webrtc/pairing";
import { ago, atTime } from "./format";
import { PairPhoneQr } from "./PairPhoneQr";
import type { MintSignInCode } from "./useSignInCode";
import type { HubSourceView } from "./useHubSources";
import type { TileVerdict } from "./verdict";
import { whereBadge } from "./where";
import { FilmIcon, MicIcon, NetCamIcon, PhoneIcon, WebcamIcon } from "./icons";
import type { Box } from "../../inference/cloud/boxes";
import { BoxOverlay } from "./BoxOverlay";
import { boxLabels } from "./boxes";
import type { CardBadges } from "./badges";
import { RuleBadges } from "./RuleBadges";
import { ALARM_AT_ATTR, ALARM_SEEN_ATTR } from "./useAlarmShortcut";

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
  /** P72: the newest cloud boxes for this tile (null = none yet), and the per-tile switch. */
  boxes?: { boxes: Box[]; at: number } | null;
  boxesOn?: boolean;
  onToggleBoxes?(on: boolean): void;
  /** P72: checks run on Nano now, which never draws boxes. */
  nanoPath?: boolean;
  /** P84: an extra control in the title row (the demo cameras' "Shuffle clip"). */
  extra?: ReactNode;
  /**
   * The unanswered alarm on this tile (critique 2026-11-28): its time for the band, and the answers
   * the phone's alert detail gives ("Seen it" / "False alarm"), plus Stop siren while it sounds.
   */
  alarm?: { at: number | null; answering: boolean; siren: boolean; onAnswer(kind: AckKind): void; onStopSiren(): void } | null;
  /** P91: the status badge and rule chips (badges.ts cardBadges); absent: no badge row. */
  badges?: CardBadges;
};

/** P91 critique (minor): a name that only repeats the room ("Kitchen camera" in the Kitchen) adds nothing. */
export function nameAddsSomething(name: string, room: string): boolean {
  const n = name.trim().toLowerCase();
  const r = room.trim().toLowerCase();
  return n !== "" && !n.startsWith(r);
}

/** The hub's one alarm mark, the same drawn triangle as the event list (not a text glyph). */
export function SevMark({ severity }: { severity: Severity }) {
  return <span className={`sev-mark sev-mark-${severity}`} aria-hidden="true" />;
}

const plain = (text: string) => text.replace(/^⚠\s*/, "");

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

function Preview({ stream, boxes }: { stream: MediaStream | null; boxes: Box[] | null }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream;
    setVideo(ref.current);
  }, [stream]);
  return (
    <>
      <video ref={ref} className="tile-video" muted autoPlay playsInline />
      {boxes && <BoxOverlay boxes={boxes} video={video} fit="cover" />}
    </>
  );
}

function endedText(v: HubSourceView): string {
  if (v.source.kind === "file") return "Video ended";
  if (!v.source.modalities.includes("video")) return "Microphone disconnected";
  return "Camera disconnected";
}

function Body({ view: v, onRetry, onPickFile, now, boxes }: Pick<Props, "view" | "onRetry" | "onPickFile"> & { now: number; boxes: Box[] | null }) {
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
          <Preview stream={v.stream} boxes={boxes} />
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

export function SourceTile({ view, verdict, alert, awake = false, onRetry, onPickFile, onRemove, now = Date.now(), hid, origin, toDataUrl, mintCode, boxes = null, boxesOn = false, onToggleBoxes, nanoPath = false, alarm = null, extra, badges }: Props) {
  const [confirming, setConfirming] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const s = view.source;
  const canBox = !!onToggleBoxes && s.modalities.includes("video");
  // P72 review: boxes belong to one live session of the source. A restart (same id, maybe a new
  // angle) starts a new session, so boxes from before it are never drawn over the new stream.
  const session = useRef<{ status: string; stream: MediaStream | null; since: number | null } | null>(null);
  if (!session.current || session.current.status !== view.status || session.current.stream !== view.stream)
    session.current = { status: view.status, stream: view.stream, since: view.status === "live" ? Date.now() : null };
  const since = session.current.since;
  const shown = canBox && boxesOn && boxes && since !== null && boxes.at >= since ? boxes : null;
  const Icon = KIND_ICON[s.kind];
  const badge = verdict.badge ? whereBadge(verdict.badge) : null;
  const cls = ["tile", alert && `alert-${alert}`, alert === "critical" && "alarm-pulse", awake && alert !== "critical" && "awake"];
  const critical = alert === "critical";
  const tileRef = useRef<HTMLElement>(null);
  // P107: an answer disables its buttons, and focus would fall to <body>. Answered from the keyboard,
  // focus stays on this card instead; A then goes on to the next alarm. Never to another alarm's
  // button: a double or held Enter must not answer it too.
  const answerFrom = (e: MouseEvent<HTMLElement>, kind: AckKind) => {
    if (e.currentTarget.closest(".tile-answers")?.contains(document.activeElement)) tileRef.current?.focus();
    alarm?.onAnswer(kind);
  };
  const options = (
    <Menu label="Camera options" buttonLabel="⋯" className="tile-menu">
      {canBox && <MenuItem onSelect={() => onToggleBoxes!(!boxesOn)}>{boxesOn ? "Hide outlines" : "Outline what the cloud sees"}</MenuItem>}
      {isWebRtcSource(s) && hid && <MenuItem onSelect={() => setShowQr((x) => !x)}>{showQr ? "Hide QR" : "Show QR"}</MenuItem>}
      <MenuItem danger onSelect={() => setConfirming(true)}>
        Remove
      </MenuItem>
    </Menu>
  );
  return (
    <article ref={tileRef} tabIndex={-1} className={cls.filter(Boolean).join(" ")} aria-label={`${s.name}, ${s.room}`} data-source-id={s.id}>
      <div className="tile-stage">
        <Body view={view} onRetry={onRetry} onPickFile={onPickFile} now={now} boxes={shown?.boxes ?? null} />
        {critical && (
          // P78 (decision 7a): an alarming tile says what, where it was decided and when, across the video.
          // Announced at once (role="alert"): this is the one loud thing on the hub.
          <div className="tile-alarm-band" role="alert">
            <SevMark severity="critical" />
            {/* Each part keeps its words together when the band wraps ("just now", never "7 s / ago"). */}
            <span className="band-text">
              {/* P91 critique #4: what and when only (the where-badge sits just below); each separator
                  travels with the part after it, so a wrap never leaves "·" hanging at a line end. */}
              {[plain(verdict.text), atTime(alarm ? alarm.at : verdict.at, now)]
                .filter(Boolean)
                .map((part, i) => (
                  <Fragment key={i}>
                    {i > 0 && " "}
                    <span className="band-part">{i > 0 ? `· ${part}` : part}</span>
                  </Fragment>
                ))}
            </span>
            {/* P100: a keyboard user's way in. Hidden from screen readers, so the alert is read once;
                the Seen it button carries aria-keyshortcuts instead. */}
            {/* P107: not while the answer saves; Seen it is disabled then and A can't reach it. */}
            {alarm && !alarm.answering && (
              <span className="band-key-hint" aria-hidden="true">
                Press A to answer
              </span>
            )}
          </div>
        )}
      </div>
      <div className="tile-info">
        {/* P91 critique #1: a fixed anatomy. Identity (never wraps), the badge row, then the verdict line. */}
        <div className="tile-title">
          <Icon className="tile-kind" />
          <span className="tile-room">{s.room}</span>
          {nameAddsSomething(s.name, s.room) && <span className="tile-name muted">{s.name}</span>}
          <span className="spacer" />
          {extra && <span className="tile-extra">{extra}</span>}
          {options}
        </div>
        {critical && alarm && (
          <div className="tile-answers" role="group" aria-label={`Answer the alarm in the ${s.room}`}>
            <button
              className="primary"
              disabled={alarm.answering}
              onClick={(e) => answerFrom(e, "seen")}
              aria-keyshortcuts="A"
              {...{ [ALARM_SEEN_ATTR]: "", [ALARM_AT_ATTR]: alarm.at ?? "" }}
            >
              Seen it
            </button>
            <button disabled={alarm.answering} onClick={(e) => answerFrom(e, "false_alarm")}>
              False alarm
            </button>
            {alarm.siren && (
              <button className="danger" onClick={alarm.onStopSiren}>
                Stop siren
              </button>
            )}
          </div>
        )}
        {badges && <RuleBadges badges={badges} critical={critical} />}
        {/* P91 polish: a "Not watching" badge already says it; a timeless verdict ("Paused") would repeat it. */}
        {(() => {
          const showVerdict = !critical && !(badges?.badge.kind === "off" && verdict.at === null);
          return (showVerdict || badge) && (
          <div className="tile-verdict-line">
            {showVerdict && (
              <span className={`tile-verdict tone-${verdict.tone}`}>
                {verdict.tone === "warning" && verdict.text.startsWith("⚠") && <SevMark severity="warning" />}
                <span>{plain(verdict.text)}</span>
                {verdict.at !== null && <span className="muted"> · {ago(verdict.at, now)}</span>}
              </span>
            )}
            <span className="spacer" />
            {badge && (
              <span className={`badge where-badge where-${badge.where}`} title={badge.title}>
                {badge.label}
              </span>
            )}
          </div>
          );
        })()}
        {verdict.lastCheckFailed && <div className="muted small">last check failed</div>}
        {canBox && boxesOn && view.status === "live" && (
          <div className="tile-boxes-caption muted small">
            {shown ? ["cloud", boxLabels(shown.boxes), ago(shown.at, now)].filter(Boolean).join(" · ") : `Outlines come from cloud checks; none yet${nanoPath ? " (checks on this laptop don't draw them)" : ""}`}
          </div>
        )}
        {view.error && view.status !== "error" && (
          // The pipeline failed while the source itself is fine (or idle): checks have stopped.
          <div className="tile-checks-stopped small">
            <span className="error">{`Checks stopped: ${view.error}`}</span> <button onClick={onRetry}>Retry</button>
          </div>
        )}
        {showQr && hid && <PairPhoneQr url={joinUrl(origin ?? joinOrigin(), { hid, sourceId: s.id })} toDataUrl={toDataUrl} {...(mintCode !== undefined && { mintCode })} />}
        {((isWebRtcSource(s) && view.status === "live") || confirming) && (
          <div className="tile-actions">
            {isWebRtcSource(s) && view.status === "live" && <PingButton source={s} />}
            {confirming && (
              <>
                <span>Remove this source?</span>
                <button onClick={onRemove}>Yes</button>
                <button onClick={() => setConfirming(false)}>No</button>
              </>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
