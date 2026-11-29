// P88 "Surprise me": shows a rules-collection rule this home isn't using as a card to add, never a custom
// copy (the collection's rules carry presence, fire and stillness logic a sentence would lose).
import { useRef, useState, type SVGProps } from "react";
import type { BuiltinRule } from "../../../rules/model";
import { collectionSummary } from "./collectionSummary";
import { SEVERITY_LABEL } from "./severity";

const shuffle = <T,>(xs: T[]): T[] => {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

/** Cycles through `unused` in a shuffled order: every rule once before any repeats; skips ones now in use. */
export function useSurprise(unused: BuiltinRule[]): { current: BuiltinRule | null; next: () => void; clear: () => void } {
  const queue = useRef<string[]>([]);
  const [id, setId] = useState<string | null>(null);
  const ids = unused.map((r) => r.id);
  const next = () => {
    queue.current = queue.current.filter((x) => ids.includes(x));
    if (queue.current.length === 0) {
      // A new round; don't open it with the rule on screen now.
      const round = shuffle(ids);
      if (round.length > 1 && round[0] === id) round.push(round.shift()!);
      queue.current = round;
    }
    setId(queue.current.shift() ?? null);
  };
  return { current: unused.find((r) => r.id === id) ?? null, next, clear: () => setId(null) };
}

export const ShuffleIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" width={16} height={16} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...p}>
    <path d="M3 7h3.5c4 0 6 10 10 10H21M3 17h3.5c1.6 0 2.8-1.6 3.9-3.6M13.6 9.6C14.7 8.2 15.7 7 17 7h4" />
    <path d="M18.5 4.5 21 7l-2.5 2.5M18.5 14.5 21 17l-2.5 2.5" />
  </svg>
);

export function SurpriseCard({ rule, onAdd, onOwn }: { rule: BuiltinRule; onAdd: (id: string) => Promise<void>; onOwn: (text: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const summary = collectionSummary(rule.id);
  const add = async () => {
    setBusy(true);
    setError(null);
    try {
      await onAdd(rule.id);
    } catch (e) {
      setError(`Couldn't add ${rule.name}: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="rule-card surprise-card" aria-labelledby={`surprise-${rule.id}`}>
      <p className="rule-card-kicker">From the rules collection</p>
      <h4 id={`surprise-${rule.id}`}>{rule.name}</h4>
      <p>{summary}</p>
      <p className="rule-card-meta">
        {rule.modality === "audio" ? (
          <span className="badge where-badge where-cloud">Cloud (sound)</span>
        ) : (
          <span className="badge where-badge where-device">On this laptop</span>
        )}
        <span className={`sev sev-${rule.severity}`}>{SEVERITY_LABEL[rule.severity]}</span>
      </p>
      <div className="rule-form-buttons">
        <button type="button" className="primary" disabled={busy} onClick={() => void add()}>
          {busy ? "Adding…" : "Add rule"}
        </button>
        <button type="button" className="link" disabled={busy} onClick={() => onOwn(summary)}>
          Make it my own
        </button>
      </div>
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
