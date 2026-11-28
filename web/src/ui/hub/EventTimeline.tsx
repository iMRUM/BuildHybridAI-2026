import { useEffect, useRef, useState, type ReactNode } from "react";
import type { EventDoc, Rule } from "../../rules/model";
import { decisionPath, type PathKind } from "./decisionPath";
import { PATH_BADGE, isOpenAlert } from "./verdict";
import { whereBadge } from "./where";
import { eventTime } from "./format";
import type { EventsState } from "./useEvents";
import { Empty, ErrorState, Loading } from "../shell/states";
import { EmptyEventsArt } from "../art/lineArt";

export { isOpenAlert } from "./verdict";

/** Kinds whose one-line path says more than the badge does. */
const DETAILED: ReadonlySet<PathKind> = new Set<PathKind>(["pending", "dismissed", "fail-open", "skipped"]);

function Row({ e, rule, now, highlight }: { e: EventDoc; rule: Rule | undefined; now: number; highlight: boolean }) {
  const path = decisionPath(e, rule);
  const where = whereBadge(PATH_BADGE[path.kind]);
  return (
    <li className={`event sev-${e.severity} path-${path.kind}${highlight ? " highlight" : ""}`} data-id={e.id}>
      <div className="event-meta">
        <span className="event-time tabular">{eventTime(e, now)}</span>
        <span>{`${e.room} · ${e.sourceName}`}</span>
      </div>
      <div className="event-head">
        <span className="event-sev" role="img" aria-label={e.severity} />
        <strong className="event-name">{e.ruleName}</strong>
      </div>
      <div className="event-where">
        <span className={`badge where-badge where-${where.where}`}>{where.label}</span>
        {DETAILED.has(path.kind) && <span className="event-path small">{path.text}</span>}
      </div>
      {e.alertText && <div className="event-text">{e.alertText}</div>}
      {e.ack && <div className="muted small">{e.ack.kind === "seen" ? "Seen" : "Marked false alarm"}</div>}
    </li>
  );
}

/**
 * The hub's Events card. `info` (P78, decision 3) is the "Where it was decided" panel: the ⓘ in the
 * heading opens it over the card; ⓘ again, Escape or a click outside closes it. Nothing navigates.
 */
export function EventTimeline({
  state,
  rules,
  now = Date.now(),
  info,
}: {
  state: EventsState;
  rules: Map<string, Rule>;
  now?: number;
  info?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!panel.current?.contains(t) && !button.current?.contains(t)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  return (
    <section className="hub-timeline" aria-label="Events">
      <div className="timeline-head">
        <h2>Events</h2>
        {info !== undefined && (
          <button
            ref={button}
            type="button"
            className="info-button"
            aria-label="Where it was decided"
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
          >
            i
          </button>
        )}
      </div>
      {open && info !== undefined && (
        <div className="info-panel" ref={panel}>
          {info}
        </div>
      )}
      {state.status === "loading" && <Loading label="Loading events…" />}
      {state.status === "error" && <ErrorState message={`Couldn't load events: ${state.message}`} onRetry={state.retry} />}
      {state.status === "ready" && state.events.length === 0 && (
        <Empty title="No events yet." hint="When a rule matches, it shows up here." art={<EmptyEventsArt />} />
      )}
      {state.status === "ready" && state.events.length > 0 && (
        <ol className="events">
          {(() => {
            const hl = state.events.find(isOpenAlert)?.id;
            return state.events.map((e) => <Row key={e.id} e={e} rule={rules.get(e.ruleId)} now={now} highlight={e.id === hl} />);
          })()}
        </ol>
      )}
    </section>
  );
}
