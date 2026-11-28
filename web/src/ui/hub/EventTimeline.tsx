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

function Row({ e, rule, now, highlight, began }: { e: EventDoc; rule: Rule | undefined; now: number; highlight: boolean; began: EventDoc | null }) {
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
      {began && <div className="muted small">{`Began ${eventTime(began, now) === "just now" ? "just now" : `at ${eventTime(began, now)}`} with people in the room.`}</div>}
      {e.ack && <div className="muted small">{e.ack.kind === "seen" ? "Seen" : "Marked false alarm"}</div>}
    </li>
  );
}

/**
 * The hub's Events card. `superseded` (critique 2026-11-28): "people present" fire events that a
 * later unattended fire took over; they are not listed, and the fire that took over says when it began.
 */
export function EventTimeline({
  state,
  rules,
  now = Date.now(),
  superseded,
}: {
  state: EventsState;
  rules: Map<string, Rule>;
  now?: number;
  superseded?: Map<string, EventDoc>;
}) {
  const shown = state.status === "ready" ? state.events.filter((e) => !superseded?.has(e.id)) : [];
  const beganOf = (e: EventDoc): EventDoc | null => {
    if (!superseded || state.status !== "ready") return null;
    let first: EventDoc | null = null;
    for (const x of state.events) if (superseded.get(x.id)?.id === e.id) first = x; // newest first: the last is the earliest
    return first;
  };
  const hl = shown.find(isOpenAlert)?.id;
  return (
    <section className="hub-timeline" aria-label="Events">
      <div className="timeline-head">
        <h2>Events</h2>
      </div>
      {state.status === "loading" && <Loading label="Loading events…" />}
      {state.status === "error" && <ErrorState message={`Couldn't load events: ${state.message}`} onRetry={state.retry} />}
      {state.status === "ready" && shown.length === 0 && (
        <Empty title="No events yet." hint="When a rule matches, it shows up here." art={<EmptyEventsArt />} />
      )}
      {shown.length > 0 && (
        <ol className="events">
          {shown.map((e) => (
            <Row key={e.id} e={e} rule={rules.get(e.ruleId)} now={now} highlight={e.id === hl} began={beganOf(e)} />
          ))}
        </ol>
      )}
    </section>
  );
}
