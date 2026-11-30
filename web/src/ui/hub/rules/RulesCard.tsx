import type { Rule } from "../../../rules/model";
import { Empty, ErrorState, Loading } from "../../shell/states";
import type { RulesState } from "./useRules";
import { SEVERITY_LABEL } from "./severity";

/**
 * The hub's Rules card: what the home is watching for, one line per rule, with the editor one
 * click away. The editor stays the side drawer, so monitoring keeps running while rules change.
 */
export function RulesCard({ state, onEdit, open }: { state: RulesState; onEdit: () => void; open: boolean }) {
  const rules = state.status === "ready" ? state.rules : [];
  const on = rules.filter((r) => r.enabled);
  const off = rules.filter((r) => !r.enabled);
  return (
    <section className="hub-rules" aria-label="Rules">
      <div className="timeline-head">
        <h2>Rules</h2>
        {state.status === "ready" && rules.length > 0 && (
          <span className="muted small">{off.length === 0 ? `${on.length} on` : `${on.length} on, ${off.length} off`}</span>
        )}
        <span className="spacer" />
        <button onClick={onEdit} aria-expanded={open}>
          Edit rules
        </button>
      </div>
      {state.status === "loading" && <Loading label="Loading rules…" />}
      {state.status === "error" && <ErrorState message={`Couldn't load rules: ${state.message}`} onRetry={state.retry} />}
      {state.status === "ready" && rules.length === 0 && (
        <Empty title="No rules yet." hint="Add one to say what your cameras should look and listen for." />
      )}
      {rules.length > 0 && (
        <ul className="hub-rule-list">
          {[...on, ...off].map((r) => (
            <RuleLine key={r.id} rule={r} />
          ))}
        </ul>
      )}
    </section>
  );
}

function RuleLine({ rule }: { rule: Rule }) {
  return (
    <li className={`hub-rule sev-${rule.severity}${rule.enabled ? "" : " off"}`}>
      <span className="hub-rule-name">{rule.name}</span>
      <span className="hub-rule-sev">{rule.enabled ? SEVERITY_LABEL[rule.severity] : "Off"}</span>
    </li>
  );
}
