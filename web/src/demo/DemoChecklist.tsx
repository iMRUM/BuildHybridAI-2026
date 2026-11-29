// P38: "What to watch", the judge's path through the demo hub. It leads with the cloud checks (the one click a
// judge without Nano must make), then ticks one row per picked demo camera as its rule fires, then points at the
// hybrid numbers. No overlay: the judge can explore while the alerts arrive.
// Spec: docs/superpowers/specs/2026-11-29-p38-judge-path-checklist-design.md
import { useEffect, useState, type ReactNode } from "react";
import type { EventDoc, Source } from "../rules/model";
import { HYBRID_DETAILS_OPENED, OPEN_HYBRID_DETAILS } from "../ui/hub/HybridPanel";
import { checklistComplete, checklistRows, type ChecklistRow, type RowState } from "./checklist";
import { useChecklistStatus } from "./checklistStore";
import "./demo.css";

export const SPOTLIGHT_MS = 2000;

type Props = {
  uid: string;
  /** The hub's cloud-vision consent control (HubRouter.Consent). */
  consent: ReactNode;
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

function spotlight(sourceId: string) {
  const tile = document.querySelector<HTMLElement>(`[data-source-id="${CSS.escape(sourceId)}"]`);
  if (!tile) return;
  tile.scrollIntoView?.({ block: "center", behavior: "smooth" });
  tile.classList.add("tile-spotlight");
  setTimeout(() => tile.classList.remove("tile-spotlight"), SPOTLIGHT_MS);
}

export function DemoChecklist({ uid, consent, sources, events, nano, cloudVision, storage }: Props) {
  const [status, setStatus] = useChecklistStatus(uid, storage);
  const [detailsOpened, setDetailsOpened] = useState(false);
  useEffect(() => {
    const on = () => setDetailsOpened(true);
    window.addEventListener(HYBRID_DETAILS_OPENED, on);
    return () => window.removeEventListener(HYBRID_DETAILS_OPENED, on);
  }, []);
  if (status !== "open") return null;

  const rows = checklistRows({ sources, events, nano, cloudVision, detailsOpened });
  const complete = checklistComplete(rows);

  return (
    <section className="card demo-checklist" aria-labelledby="demo-checklist-title">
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
      {complete && (
        <p className="demo-checklist-done" role="status">
          All rules fired
        </p>
      )}
      <ol className="demo-checklist-rows">
        {rows.map((r) => (
          <Row key={r.kind === "camera" ? r.sourceId : r.kind} row={r} consent={consent} />
        ))}
      </ol>
    </section>
  );
}

function Row({ row, consent }: { row: ChecklistRow; consent: ReactNode }) {
  if (row.kind === "checks") {
    const label =
      row.state === "waiting" ? "Start the cloud checks" : row.nano ? "Checks run on this laptop (Gemini Nano)" : "Cloud checks are on";
    return (
      <li className={`demo-checklist-row is-${row.state}`}>
        <span className="demo-checklist-label">{label}</span>
        {row.state === "waiting" && <div className="demo-checklist-action">{consent}</div>}
      </li>
    );
  }
  if (row.kind === "details")
    return (
      <li className={`demo-checklist-row is-${row.state}`}>
        <button type="button" className="demo-checklist-hit" onClick={() => window.dispatchEvent(new Event(OPEN_HYBRID_DETAILS))}>
          <span className="demo-checklist-label">See what stayed on this laptop</span>
          <span className="demo-checklist-state">{row.state === "done" ? "Seen" : "Open"}</span>
        </button>
      </li>
    );
  return (
    <li className={`demo-checklist-row is-${row.state}`}>
      <button type="button" className="demo-checklist-hit" onClick={() => spotlight(row.sourceId)}>
        <span className="demo-checklist-label">{`${row.title} · ${row.room}`}</span>
        <span className="demo-checklist-state">{CAMERA_STATE[row.state]}</span>
      </button>
    </li>
  );
}
