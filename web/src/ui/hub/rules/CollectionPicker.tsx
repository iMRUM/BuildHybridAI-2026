// "+ New rule → From the rules collection" (P78, decision 5): the collection's rules this home is not
// using yet, each with Add. Adding turns the rule on (the existing per-household `enabled` override).
import { useState } from "react";
import type { BuiltinRule } from "../../../rules/model";
import { SEVERITY_LABEL } from "./severity";
import { collectionSummary } from "./collectionSummary";

export function CollectionPicker({ rules, onAdd }: { rules: BuiltinRule[]; onAdd: (id: string) => Promise<void> }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (rules.length === 0) return <p className="muted">Every rule in the collection is already in use.</p>;
  const add = async (r: BuiltinRule) => {
    setBusy(r.id);
    setError(null);
    try {
      await onAdd(r.id);
    } catch (e) {
      setError(`Couldn't add ${r.name}: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(null);
    }
  };
  return (
    <>
      <ul className="rule-list collection" aria-label="Rules collection">
        {rules.map((r) => (
          <li key={r.id} className={`rule-row collection-row sev-${r.severity}`}>
            <div className="collection-text">
              <div className="rule-name">
                <span>{r.name}</span>
                <span className="sev">{SEVERITY_LABEL[r.severity]}</span>
              </div>
              <p className="rule-meta">{collectionSummary(r.id)}</p>
            </div>
            <button className="compact" aria-label={`Add ${r.name}`} disabled={busy !== null} onClick={() => void add(r)}>
              {busy === r.id ? "Adding…" : "Add"}
            </button>
          </li>
        ))}
      </ul>
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
