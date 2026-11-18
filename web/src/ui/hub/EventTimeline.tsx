import type { EventDoc, Rule, Severity } from "../../rules/model";
import { decisionPath } from "./decisionPath";
import { eventTime } from "./format";
import type { EventsState } from "./useEvents";

const GLYPH: Record<Severity, string> = { critical: "▲", warning: "●", info: "·" };

/** An event that still wants someone's attention. */
export function isOpenAlert(e: EventDoc): boolean {
  return e.ack === null && e.status !== "dismissed" && (e.severity === "warning" || e.severity === "critical");
}

function Row({ e, rule, now, highlight }: { e: EventDoc; rule: Rule | undefined; now: number; highlight: boolean }) {
  const path = decisionPath(e, rule);
  return (
    <li className={`event sev-${e.severity} path-${path.kind}${highlight ? " highlight" : ""}`} data-id={e.id}>
      <div className="event-head">
        <span className="event-time">{eventTime(e, now)}</span>
        <span className="event-glyph" aria-label={e.severity}>
          {GLYPH[e.severity]}
        </span>
        <strong>{e.ruleName}</strong>
      </div>
      <div className="muted small">{`${e.room} · ${e.sourceName}`}</div>
      <div className="event-path small">{path.text}</div>
      {e.alertText && <div className="event-text">{e.alertText}</div>}
      {e.ack && <div className="muted small">{e.ack.kind === "seen" ? "Seen" : "Marked false alarm"}</div>}
    </li>
  );
}

export function EventTimeline({ state, rules, now = Date.now() }: { state: EventsState; rules: Map<string, Rule>; now?: number }) {
  return (
    <section className="hub-timeline" aria-label="Events">
      <h2>Events</h2>
      {state.status === "loading" && <p className="muted">Loading events…</p>}
      {state.status === "error" && (
        <div className="error">
          <p>Couldn't load events: {state.message}</p>
          <button onClick={state.retry}>Retry</button>
        </div>
      )}
      {state.status === "ready" && state.events.length === 0 && (
        <p className="muted">No events yet. When a rule matches, it shows up here.</p>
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
