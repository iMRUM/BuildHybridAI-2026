import { useEffect, useRef, useState } from "react";
import { ms } from "./format";
import { decisionWords } from "./verdict";
import type { Rule } from "../../rules/model";
import { DAILY_CLOUD_FRAMES, VISION_INTERVAL_MS } from "../../inference/router/cap";
import { nanoProps } from "./nano";
import type { HubModelStatus, HubRouterSnapshot } from "./routerPort";

function modelText(snap: HubRouterSnapshot): { text: string; tone: "ok" | "warn" } {
  if (snap.state === "cloud-vision") return { text: "Cameras checked in the cloud", tone: "warn" };
  if (snap.state === "starting") return { text: "Looking for Gemini Nano…", tone: "warn" };
  if (snap.state === "locked") return { text: "Running in another tab", tone: "warn" };
  if (snap.state === "off" && snap.error) return { text: "Hub didn't start — reload to retry", tone: "warn" };
  const m: HubModelStatus = snap.model;
  switch (m.state) {
    case "available":
      return { text: "Gemini Nano ready", tone: "ok" };
    case "downloading":
      return { text: `Downloading Gemini Nano…${m.progress !== null ? ` ${Math.round(m.progress * 100)}%` : ""}`, tone: "warn" };
    case "downloadable":
      return { text: "Gemini Nano can be downloaded", tone: "warn" };
    default:
      // Not danger, so not red (brief §1): the status strip says what this means.
      return { text: "No Gemini Nano in this Chrome", tone: "warn" };
  }
}

const n = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

function counterText(checks: number, confirmations: number, frames: number, clips: number, withoutCause: number, videoClips: number): string {
  const framesText =
    withoutCause > 0
      ? `${n(frames, "frame left your devices", "frames left your devices")}, ${withoutCause} without a reason`
      : n(frames, "frame left your devices, with a reason", "frames left your devices, all with a reason");
  return [
    n(checks, "check on this laptop", "checks on this laptop"),
    n(confirmations, "double-check in the cloud", "double-checks in the cloud"),
    framesText,
    n(clips, "sound checked in the cloud", "sounds checked in the cloud"),
    ...(videoClips > 0 ? [n(videoClips, "video clip left your devices with an alert", "video clips left your devices with alerts")] : []),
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

/** "Median: 1.4 s on this laptop · 3.1 s in the cloud", leaving out a side with no timing yet. */
function medians(snap: HubRouterSnapshot): string | null {
  const parts = [
    snap.device.latency.median !== null ? `${ms(snap.device.latency.median)} on this laptop` : null,
    snap.cloud.latency.median !== null ? `${ms(snap.cloud.latency.median)} in the cloud` : null,
  ].filter(Boolean);
  return parts.length ? `Median: ${parts.join(" · ")}` : null;
}

/**
 * The path of light (brief §6) in the hub's status strip: checks on this laptop → double-checks in
 * the cloud → frames that left the home, with "How it decided" opening the numbers and the last
 * decisions under it. Without Gemini Nano there is no laptop path to draw, so it says what runs
 * instead (cloud vision) or nothing at all (paused) — never a 0 → 0 → N story. The pools are drawn
 * for the eye; screen readers get the same counts as one sentence. `text`: P36 text answers by
 * where they ran. `rules` names matches in the decisions table.
 */
/** P38: dispatched on `window` to open the "How it decided" details; the panel then announces the opening. */
export const OPEN_HYBRID_DETAILS = "hearthguard:open-hybrid-details";
export const HYBRID_DETAILS_OPENED = "hearthguard:hybrid-details-opened";

export function HybridPanel({
  snap,
  text,
  rules,
  compact = false,
}: {
  snap: HubRouterSnapshot;
  text?: { device: number; cloud: number };
  rules?: Map<string, Rule>;
  /** One line for the header bar; the numbers open as a dropdown under it. */
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const panel = useRef<HTMLElement>(null);
  const on = snap.connected;
  const mode = snap.state === "cloud-vision" ? "cloud" : snap.model.state === "available" || !on ? "laptop" : "paused";
  const tally = text && text.device + text.cloud > 0 && (
    <span data-testid="text-tally">{`${n(text.device, "answer", "answers")} on this laptop · ${text.cloud} in the cloud`}</span>
  );
  // Paused with nothing heard either: there is no path to show, and the strip already says why.
  const hidden = on && mode === "paused" && snap.audioClipsUploaded === 0 && !tally;
  // The details (and their toggle) show only while connected and not hidden.
  const canOpen = on && !hidden;
  const canOpenRef = useRef(canOpen);
  canOpenRef.current = canOpen;
  // P38: the demo checklist hears when the details open, however they were opened.
  const wasOpen = useRef(false);
  useEffect(() => {
    const shown = open && canOpen;
    if (shown && !wasOpen.current) window.dispatchEvent(new Event(HYBRID_DETAILS_OPENED));
    wasOpen.current = shown;
  }, [open, canOpen]);
  // P38: and can open them from its last row, but only while there is something to show.
  useEffect(() => {
    const onOpen = () => {
      if (!canOpenRef.current) return;
      setOpen(true);
      panel.current?.scrollIntoView?.({ block: "nearest" });
    };
    window.addEventListener(OPEN_HYBRID_DETAILS, onOpen);
    return () => window.removeEventListener(OPEN_HYBRID_DETAILS, onOpen);
  }, []);
  // The dropdown closes on Escape, like the menus.
  useEffect(() => {
    if (!compact || !open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [compact, open]);
  const frames = snap.framesUploaded.confirm + snap.framesUploaded.vision + snap.framesUploaded.snapshot;
  const checks = on ? snap.device.checks : null;
  const confirmations = on ? snap.cloud.confirmations : null;
  const left = on ? frames : null;
  const without = on ? snap.framesUploadedWithoutCause : 0;
  const framesLabel =
    without > 0
      ? `${word(left, "frame left your devices", "frames left your devices")}, ${without} without a reason`
      : on
        ? word(left, "frame left your devices, with a reason", "frames left your devices, all with a reason")
        : "frames left your devices";
  const median = on ? medians(snap) : null;

  if (hidden) return null;

  return (
    <section ref={panel} className={`hybrid-panel path path-${mode}${open && !compact ? " wide" : ""}${compact ? " path-compact" : ""}`} aria-labelledby="hybrid-panel-title">
      <h3 id="hybrid-panel-title" className="sr-only">
        Where it was decided
      </h3>
      <div className="path-row">
        {mode === "laptop" && (
          <div className="path-pools" aria-hidden="true">
            <Pool id="device" count={checks} label={word(checks, "check on this laptop", "checks on this laptop")} />
            <span className="path-line path-line-1" />
            <Pool id="cloud" count={confirmations} label={word(confirmations, "double-check in the cloud", "double-checks in the cloud")} />
            <span className="path-line path-line-2" />
            <Pool id="frames" count={left} label={framesLabel} warn={without > 0} />
          </div>
        )}
        {mode === "cloud" && (
          <div className="path-pools" aria-hidden="true">
            <Pool id="cloud" count={left} label={`${word(left, "frame", "frames")} checked in the cloud`} warn={without > 0} />
          </div>
        )}
        <div className={`path-meta${compact ? " path-meta-compact" : ""}`}>
          {on ? (
            <>
              <p className="sr-only">
                {mode === "cloud"
                  ? `${n(frames, "frame", "frames")} checked in the cloud · ${n(snap.audioClipsUploaded, "sound checked in the cloud", "sounds checked in the cloud")}`
                  : counterText(snap.device.checks, snap.cloud.confirmations, frames, snap.audioClipsUploaded, without, snap.videoClipsUploaded)}
              </p>
              {mode === "cloud" && (
                <span>{`No Gemini Nano here, so each camera sends at most 1 frame every ${VISION_INTERVAL_MS / 1000} s, ${DAILY_CLOUD_FRAMES} a day.`}</span>
              )}
              {(mode === "laptop" || snap.audioClipsUploaded > 0) && (
                <span aria-hidden="true">{n(snap.audioClipsUploaded, "sound checked in the cloud", "sounds checked in the cloud")}</span>
              )}
              {snap.videoClipsUploaded > 0 && (
                <span aria-hidden="true">{n(snap.videoClipsUploaded, "video clip left your devices with an alert", "video clips left your devices with alerts")}</span>
              )}
              {median && <span>{median}</span>}
            </>
          ) : snap.state === "starting" ? (
            <span>Starting the checks…</span>
          ) : (
            <span>Counts appear once the hub is running.</span>
          )}
          {tally}
          {on && (
            <button className="link hub-strip-toggle" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
              {open ? "Hide details" : "How it decided"}
            </button>
          )}
        </div>
      </div>
      {open && on && (
        <div className={`hub-strip-details${compact ? " hub-details-pop" : ""}`}>
          <dl>
            <dt>Frames sent to double-check</dt>
            <dd>{snap.framesUploaded.confirm}</dd>
            <dt>Frames checked in the cloud (no Gemini Nano)</dt>
            <dd>{snap.framesUploaded.vision}</dd>
            <dt>Alert snapshots sent to phones</dt>
            <dd>{snap.framesUploaded.snapshot}</dd>
            <dt>Frames sent without a reason</dt>
            <dd>{snap.framesUploadedWithoutCause}</dd>
            <dt>Sounds checked in the cloud</dt>
            <dd>{snap.audioClipsUploaded}</dd>
            <dt>Video clips uploaded with alerts</dt>
            <dd>{snap.videoClipsUploaded}</dd>
            <dt>False alarms avoided</dt>
            <dd>{snap.cloud.dismissed}</dd>
            <dt>Skipped while busy</dt>
            <dd>{snap.device.dropped}</dd>
            <dt>Frames held back: one per camera every 10 s</dt>
            <dd>{snap.cloud.spaced}</dd>
            <dt>Frames not sent: daily cloud limit reached or cloud paused</dt>
            <dd>{snap.cloud.capped}</dd>
            <dt>Checks that failed</dt>
            <dd>{snap.device.failures}</dd>
            <dt>Waiting to be checked</dt>
            <dd>{snap.queueDepth}</dd>
            <dt>Slowest 5%, on this laptop</dt>
            <dd>{ms(snap.device.latency.p95)}</dd>
            <dt>Slowest 5%, in the cloud</dt>
            <dd>{ms(snap.cloud.latency.p95)}</dd>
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
