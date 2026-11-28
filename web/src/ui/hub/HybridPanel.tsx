import { useState } from "react";
import { ms } from "./format";
import { decisionWords } from "./verdict";
import type { Rule } from "../../rules/model";
import { nanoProps } from "./nano";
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
const big = (count: number) => count.toLocaleString("en-US");

/** Model status pill for the hub bar: "Gemini Nano ready" with a still teal glow, or why it isn't. */
export function ModelStatus({ snap, fake = false }: { snap: HubRouterSnapshot; fake?: boolean }) {
  const model = modelText(snap);
  return (
    <>
      <span className={`pill model-pill pill-${model.tone}`} {...nanoProps(model.text)}>
        <span className={`model-dot${model.tone === "ok" ? " glow-static" : ""}`} aria-hidden="true" />
        {model.text}
      </span>
      {fake && <span className="pill pill-fake">Fake data</span>}
    </>
  );
}

function Pool({ id, count, label, warn = false }: { id: string; count: number | null; label: string; warn?: boolean }) {
  return (
    <div className={`pool pool-${id}`} data-testid={`pool-${id}`}>
      <span className={`pool-count tabular${count === null ? " muted" : ""}`}>{count === null ? "–" : big(count)}</span>
      <span className={`pool-label${warn ? " warn" : ""}`}>{label}</span>
    </div>
  );
}

const word = (count: number | null, one: string, many: string) => (count === 1 ? one : many);

/**
 * "Where it was decided" (P78, decision 3): the path of light (brief §6) as a short vertical path —
 * on-device checks → cloud confirmations → frames that left the home — opened from the ⓘ on the
 * Events card. The pools are drawn for the eye; screen readers get the same counts as one sentence.
 * `text`: P36 text-assistant answers (PREFER_ON_DEVICE) by where they ran. `rules` names matches in
 * the decisions table.
 */
export function HybridPanel({
  snap,
  text,
  rules,
}: {
  snap: HubRouterSnapshot;
  text?: { device: number; cloud: number };
  rules?: Map<string, Rule>;
}) {
  const [open, setOpen] = useState(false);
  const frames = snap.framesUploaded.confirm + snap.framesUploaded.vision + snap.framesUploaded.snapshot;
  const on = snap.connected;
  const checks = on ? snap.device.checks : null;
  const confirmations = on ? snap.cloud.confirmations : null;
  const left = on ? frames : null;
  const without = on ? snap.framesUploadedWithoutCause : 0;
  const framesLabel =
    without > 0
      ? `${word(left, "frame left the home", "frames left the home")}, ${without} without a reason`
      : on
        ? word(left, "frame left the home, with a reason", "frames left the home, all with a reason")
        : "frames left the home";

  return (
    <section className={`hybrid-panel path${open ? " wide" : ""}`} aria-labelledby="hybrid-panel-title">
      <h3 id="hybrid-panel-title">Where it was decided</h3>
      <div className="path-row">
        <div className="path-pools" aria-hidden="true">
          <Pool id="device" count={checks} label={word(checks, "on-device check", "on-device checks")} />
          <span className="path-line path-line-1" />
          <Pool id="cloud" count={confirmations} label={word(confirmations, "cloud confirmation", "cloud confirmations")} />
          <span className="path-line path-line-2" />
          <Pool id="frames" count={left} label={framesLabel} warn={without > 0} />
        </div>
        <div className="path-meta">
          {on ? (
            <>
              <p className="sr-only">
                {counterText(snap.device.checks, snap.cloud.confirmations, frames, snap.audioClipsUploaded, without, snap.videoClipsUploaded)}
              </p>
              <span aria-hidden="true">{n(snap.audioClipsUploaded, "sound clip checked in the cloud", "sound clips checked in the cloud")}</span>
              {snap.videoClipsUploaded > 0 && (
                <span aria-hidden="true">{n(snap.videoClipsUploaded, "video clip sent to a backup contact", "video clips sent to backup contacts")}</span>
              )}
              <span>{`on-device ${ms(snap.device.latency.median)} median · cloud ${ms(snap.cloud.latency.median)} median`}</span>
            </>
          ) : snap.state === "starting" ? (
            <span>Starting the hybrid loop…</span>
          ) : (
            <span>Router not connected yet — counts appear when the hybrid loop is running.</span>
          )}
          {text && text.device + text.cloud > 0 && (
            <span data-testid="text-tally">{`${n(text.device, "answer", "answers")} on-device · ${text.cloud} in cloud`}</span>
          )}
          {on && (
            <button className="link hub-strip-toggle" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
              {open ? "Hide details" : "Details"}
            </button>
          )}
        </div>
      </div>
      {snap.state === "locked" && <p className="hub-notice">The hub is already running in another tab.</p>}
      {open && on && (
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
            <thead>
              <tr>
                <th scope="col">Time</th>
                <th scope="col">Where</th>
                <th scope="col">What</th>
                <th scope="col">Camera</th>
                <th scope="col">Result</th>
                <th scope="col">Took</th>
              </tr>
            </thead>
            <tbody>
              {snap.recent.slice(0, 10).map((d, i) => {
                const row = decisionWords(d, rules);
                return (
                  <tr key={`${d.at}-${i}`} data-testid="decision-row">
                    <td className="tabular">{time(d.at)}</td>
                    <td>
                      <span className={`badge where-badge where-${row.where}`}>{row.whereLabel}</span>
                    </td>
                    <td>{row.what}</td>
                    <td>{`${d.room} · ${d.sourceName}`}</td>
                    <td>{row.result}</td>
                    <td className="tabular">{ms(d.latencyMs)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
