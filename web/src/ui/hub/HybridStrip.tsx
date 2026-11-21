import { useState } from "react";
import { ms } from "./format";
import type { HubModelStatus, HubRouterSnapshot } from "./routerPort";

function modelText(snap: HubRouterSnapshot): { text: string; tone: "ok" | "warn" | "bad" } {
  if (snap.state === "cloud-vision") return { text: "Cloud vision mode", tone: "warn" };
  if (snap.state === "starting") return { text: "Checking on-device AI…", tone: "warn" };
  if (snap.state === "locked") return { text: "Running in another tab", tone: "warn" };
  if (snap.state === "off" && snap.error) return { text: "Hub didn't start — reload to retry", tone: "bad" };
  const m: HubModelStatus = snap.model;
  switch (m.state) {
    case "available":
      return { text: "Gemini Nano ready", tone: "ok" };
    case "downloading":
      return { text: `Downloading model…${m.progress !== null ? ` ${Math.round(m.progress * 100)}%` : ""}`, tone: "warn" };
    case "downloadable":
      return { text: "Gemini Nano can be downloaded", tone: "warn" };
    default:
      return { text: "On-device AI unavailable — cameras paused", tone: "bad" };
  }
}

const n = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

function counterText(checks: number, confirmations: number, frames: number, clips: number, withoutCause: number, videoClips: number): string {
  const framesText =
    withoutCause > 0
      ? `${n(frames, "frame left the home", "frames left the home")}, ${withoutCause} without a reason`
      : n(frames, "frame left the home, with a reason", "frames left the home, all with a reason");
  return [
    n(checks, "on-device check", "on-device checks"),
    n(confirmations, "cloud confirmation", "cloud confirmations"),
    framesText,
    n(clips, "sound clip checked in the cloud", "sound clips checked in the cloud"),
    ...(videoClips > 0 ? [n(videoClips, "video clip left the home", "video clips left the home")] : []),
  ].join(" · ");
}

const time = (at: number) => new Date(at).toLocaleTimeString();

/** Always-visible one-line hybrid story: model status, counts, latencies; details on demand. */
/** `text`: P36 text-assistant answers (PREFER_ON_DEVICE) by where they ran. */
export function HybridStrip({ snap, fake = false, text }: { snap: HubRouterSnapshot; fake?: boolean; text?: { device: number; cloud: number } }) {
  const [open, setOpen] = useState(false);
  const model = modelText(snap);
  const frames = snap.framesUploaded.confirm + snap.framesUploaded.vision + snap.framesUploaded.snapshot;

  return (
    <section className="hub-strip" aria-label="Hybrid AI status">
      <span className={`pill pill-${model.tone}`}>
        <span aria-hidden="true">●</span> {model.text}
      </span>
      {fake && <span className="pill pill-fake">FAKE DATA</span>}
      <div className="hub-strip-counts">
        {snap.connected ? (
          <>
            <strong>
              {counterText(snap.device.checks, snap.cloud.confirmations, frames, snap.audioClipsUploaded, snap.framesUploadedWithoutCause, snap.videoClipsUploaded)}
            </strong>
            <span className="muted">{`on-device ${ms(snap.device.latency.median)} median · cloud ${ms(snap.cloud.latency.median)} median`}</span>
          </>
        ) : snap.state === "starting" ? (
          <span className="muted">Starting the hybrid loop…</span>
        ) : (
          <span className="muted">Router not connected yet — counts appear when the hybrid loop is running.</span>
        )}
        {text && text.device + text.cloud > 0 && (
          <span className="muted" data-testid="text-tally">{`${n(text.device, "answer", "answers")} on-device · ${text.cloud} in cloud`}</span>
        )}
      </div>
      {snap.connected && (
        <button className="hub-strip-toggle" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {open ? "Hide details ▴" : "Details ▾"}
        </button>
      )}
      {snap.state === "locked" && <p className="hub-notice">The hub is already running in another tab.</p>}
      {open && snap.connected && (
        <div className="hub-strip-details">
          <dl>
            <dt>Frames sent to confirm</dt>
            <dd>{snap.framesUploaded.confirm}</dd>
            <dt>Frames sent in cloud vision mode</dt>
            <dd>{snap.framesUploaded.vision}</dd>
            <dt>Alert snapshots sent to phones</dt>
            <dd>{snap.framesUploaded.snapshot}</dd>
            <dt>Frames sent without a reason</dt>
            <dd>{snap.framesUploadedWithoutCause}</dd>
            <dt>Sound clips checked in the cloud</dt>
            <dd>{snap.audioClipsUploaded}</dd>
            <dt>Video clips sent to backup contacts</dt>
            <dd>{snap.videoClipsUploaded}</dd>
            <dt>False alarms avoided</dt>
            <dd>{snap.cloud.dismissed}</dd>
            <dt>Dropped / capped / failed checks</dt>
            <dd>{`${snap.device.dropped} / ${snap.cloud.capped} / ${snap.device.failures}`}</dd>
            <dt>Queue</dt>
            <dd>{snap.queueDepth}</dd>
            <dt>p95 latency</dt>
            <dd>{`on-device ${ms(snap.device.latency.p95)} · cloud ${ms(snap.cloud.latency.p95)}`}</dd>
          </dl>
          <table className="hub-decisions">
            <caption>Last 10 decisions</caption>
            <tbody>
              {snap.recent.slice(0, 10).map((d, i) => (
                <tr key={`${d.at}-${i}`} data-testid="decision-row">
                  <td>{time(d.at)}</td>
                  <td>{d.where === "device" ? "on-device" : "cloud"}</td>
                  <td>{d.kind}</td>
                  <td>{`${d.room} · ${d.sourceName}`}</td>
                  <td>{d.outcome}</td>
                  <td>{ms(d.latencyMs)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
