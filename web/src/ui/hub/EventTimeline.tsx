import type { EventDoc, Rule } from "../../rules/model";
import { decisionPath, type PathKind } from "./decisionPath";
import { PATH_BADGE } from "./verdict";
import { whereBadge } from "./where";
import { eventTime } from "./format";
import type { EventsState } from "./useEvents";
import { Empty, ErrorState, Loading } from "../shell/states";

/** An event that still wants someone's attention. */
export function isOpenAlert(e: EventDoc): boolean {
  return e.ack === null && e.status !== "dismissed" && (e.severity === "warning" || e.severity === "critical");
}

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

export function EventTimeline({ state, rules, now = Date.now() }: { state: EventsState; rules: Map<string, Rule>; now?: number }) {
  return (
    <section className="hub-timeline" aria-label="Events">
      <h2>Events</h2>
      {state.status === "loading" && <Loading label="Loading events…" />}
      {state.status === "error" && <ErrorState message={`Couldn't load events: ${state.message}`} onRetry={state.retry} />}
      {state.status === "ready" && state.events.length === 0 && (
        <Empty title="No events yet." hint="When a rule matches, it shows up here." />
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
