// P38: "What to watch", the judge's path through the demo hub. It leads with the cloud checks (the one click a
// judge without Nano must make), then ticks one row per picked demo camera as its rule fires, then points at the
// hybrid numbers. No overlay: the judge can explore while the alerts arrive.
// Spec: docs/superpowers/specs/2026-11-29-p38-judge-path-checklist-design.md
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import type { EventDoc, Source } from "../rules/model";
import { HYBRID_DETAILS_OPENED, OPEN_HYBRID_DETAILS } from "../ui/hub/HybridPanel";
import { manifestVersion, subscribeManifest } from "./clips";
import { checklistComplete, checklistRows, firedSourceIds, type ChecklistRow, type RowState } from "./checklist";
import { useChecklistStatus } from "./checklistStore";
import "./demo.css";

export const SPOTLIGHT_MS = 2000;
const ROWS_ID = "demo-checklist-rows";

type Props = {
  uid: string;
  /** The hub's cloud-vision consent control (HubRouter.Consent). */
  consent: ReactNode;
  /** False until the hub's router is ready to show the consent control (it renders nothing before). */
  consentReady?: boolean;
  sources: Source[];
  events: EventDoc[];
  nano: boolean;
  cloudVision: boolean;
  storage?: Storage;
};

const CAMERA_STATE: Record<RowState, string> = {
  done: "Fired",
  waiting: "Waiting…",
  quiet: "Should stay quiet",
  alerted: "Alerted",
  "no-clip": "No clip yet",
};

/** One pending un-highlight per camera, so a repeat click restarts the full highlight instead of cutting it short. */
const spotlightTimers = new Map<string, ReturnType<typeof setTimeout>>();

function spotlight(sourceId: string) {
  const tile = document.querySelector<HTMLElement>(`[data-source-id="${CSS.escape(sourceId)}"]`);
  if (!tile) return;
  tile.scrollIntoView?.({ block: "center", behavior: "smooth" });
  tile.classList.add("tile-spotlight");
  clearTimeout(spotlightTimers.get(sourceId));
  spotlightTimers.set(
    sourceId,
    setTimeout(() => {
      spotlightTimers.delete(sourceId);
      tile.classList.remove("tile-spotlight");
    }, SPOTLIGHT_MS),
  );
}

export function DemoChecklist({ uid, consent, consentReady = true, sources, events, nano, cloudVision, storage }: Props) {
  const [status, setStatus] = useChecklistStatus(uid, storage);
  const [detailsOpened, setDetailsOpened] = useState(false);
  useEffect(() => {
    const on = () => setDetailsOpened(true);
    window.addEventListener(HYBRID_DETAILS_OPENED, on);
    return () => window.removeEventListener(HYBRID_DETAILS_OPENED, on);
  }, []);
  // The hub keeps only the newest 50 events: remember every source seen firing, so a tick never falls out.
  // Merging is idempotent, so doing it during render is safe under StrictMode's double render.
  const latch = useRef({ uid, ids: new Set<string>() });
  if (latch.current.uid !== uid) latch.current = { uid, ids: new Set() };
  for (const id of firedSourceIds(events)) latch.current.ids.add(id);
  const [showSteps, setShowSteps] = useState(false);
  // "No clip yet" reads the clip manifest: redraw when it arrives, not only when the hub happens to.
  useSyncExternalStore(subscribeManifest, manifestVersion);
  const rows = checklistRows({ sources, events, nano, cloudVision, detailsOpened, fired: latch.current.ids });
  const complete = checklistComplete(rows);
  // Collapsing removes the rows; if one of them had keyboard focus, hand it to "Show steps" instead of the page.
  // Read during render, before the commit removes the focused row.
  const cardRef = useRef<HTMLElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const wasComplete = useRef(complete);
  const refocus = useRef(false);
  if (complete && !wasComplete.current) refocus.current = !!cardRef.current?.contains(document.activeElement);
  useLayoutEffect(() => {
    if (complete && refocus.current) toggleRef.current?.focus();
    refocus.current = false;
    wasComplete.current = complete;
  }, [complete]);
  if (status !== "open") return null;

  // Done collapses the card to its one line; a card that is no longer done shows every row again.
  if (!complete && showSteps) setShowSteps(false);
  const rowsOpen = !complete || showSteps;

  return (
    <section ref={cardRef} className="card demo-checklist" aria-labelledby="demo-checklist-title">
      <header className="demo-checklist-head">
        <h2 id="demo-checklist-title">What to watch</h2>
        {complete ? (
          <button type="button" className="link" onClick={() => setStatus("done")}>
            Hide
          </button>
        ) : (
          <button type="button" className="link" onClick={() => setStatus("skipped")}>
            Skip
          </button>
        )}
      </header>
      {/* Mounted from the first render, so screen readers announce the text when it arrives. */}
      <p className="demo-checklist-done" role="status">
        {complete ? "All rules fired" : ""}
      </p>
      {!complete && <p className="demo-checklist-intro">Each camera's rule fires within a few minutes. Click a row to find its camera.</p>}
      {complete && (
        <button ref={toggleRef} type="button" className="link demo-checklist-toggle" aria-expanded={showSteps} aria-controls={ROWS_ID} onClick={() => setShowSteps((v) => !v)}>
          {showSteps ? "Hide steps" : "Show steps"}
        </button>
      )}
      {rowsOpen && (
        <ol className="demo-checklist-rows" id={ROWS_ID}>
          {rows.map((r) => (
            <Row key={r.kind === "camera" ? r.sourceId : r.kind} row={r} consent={consentReady ? consent : <GettingReady />} />
          ))}
        </ol>
      )}
    </section>
  );
}

/** A drawn mark per row state, in the hub's line-icon style (24×24, currentColor stroke). */
function Mark({ state }: { state: RowState }) {
  return (
    <svg className="demo-checklist-mark" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {state === "done" ? (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="m8 12.5 2.8 2.8L16.2 9.6" />
        </>
      ) : state === "alerted" ? (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7.5v5.5M12 16.5v.01" />
        </>
      ) : state === "quiet" || state === "no-clip" ? (
        <path d="M8 12h8" />
      ) : (
        <circle cx="12" cy="12" r="9" strokeDasharray="3 3.2" />
      )}
    </svg>
  );
}

/** Holds row 1's place while the router starts, so the row never asks for a click it cannot take. */
function GettingReady() {
  return (
    <button type="button" disabled>
      Getting ready…
    </button>
  );
}

function Text({ label, sub }: { label: string; sub: string }) {
  return (
    <span className="demo-checklist-text">
      <span className="demo-checklist-label">{label}</span>
      <span className="demo-checklist-sub">{sub}</span>
    </span>
  );
}

function Row({ row, consent }: { row: ChecklistRow; consent: ReactNode }) {
  if (row.kind === "checks") {
    const [label, sub] =
      row.state === "waiting"
        ? ["Start the cloud checks", "Gemini Nano isn't ready in this Chrome"]
        : row.nano
          ? ["Checks run on this laptop (Gemini Nano)", "The cloud only double-checks a match"]
          : ["Cloud checks are on", "At most 1 frame every 10 s per camera"];
    return (
      <li className={`demo-checklist-row is-${row.state}`}>
        <div className="demo-checklist-line">
          <Mark state={row.state} />
          <Text label={label} sub={sub} />
        </div>
        {row.state === "waiting" && <div className="demo-checklist-action">{consent}</div>}
      </li>
    );
  }
  if (row.kind === "details")
    return (
      <li className={`demo-checklist-row is-${row.state}`}>
        <button type="button" className="demo-checklist-line demo-checklist-hit" onClick={() => window.dispatchEvent(new Event(OPEN_HYBRID_DETAILS))}>
          <Mark state={row.state} />
          <Text label="See how it decided" sub="This laptop or the cloud, check by check" />
          <span className="demo-checklist-state">{row.state === "done" ? "Seen" : "Open"}</span>
        </button>
      </li>
    );
  return (
    <li className={`demo-checklist-row is-${row.state}`}>
      <button type="button" className="demo-checklist-line demo-checklist-hit" onClick={() => spotlight(row.sourceId)}>
        <Mark state={row.state} />
        <Text label={row.title} sub={row.room} />
        <span className="demo-checklist-state">{CAMERA_STATE[row.state]}</span>
      </button>
    </li>
  );
}
