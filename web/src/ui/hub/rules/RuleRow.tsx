import { useState } from "react";
import type { SoundDoc } from "../../../actions/soundsRepo";
import type { Rule, Source } from "../../../rules/model";
import { EyeIcon, MicIcon } from "../../shell/icons";
import { describeActions, describeSources } from "./describe";
import { SEVERITY_LABEL } from "./severity";

/** One rule: on/off switch (saved immediately, reverted on failure), summary, Edit. */
export function RuleRow({
  rule,
  sources,
  uploads,
  onToggle,
  onEdit,
}: {
  rule: Rule;
  sources: Source[];
  uploads: SoundDoc[];
  onToggle: (enabled: boolean) => Promise<void>;
  onEdit: () => void;
}) {
  const [pending, setPending] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const on = pending ?? rule.enabled;

  const toggle = async () => {
    const next = !on;
    setPending(next);
    setError(null);
    try {
      await onToggle(next);
    } catch (e) {
      setError(`Couldn't save: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setPending(null);
    }
  };

  return (
    <li className={`rule-row sev-${rule.severity}${on ? "" : " off"}`}>
      <input
        type="checkbox"
        role="switch"
        className="switch"
        aria-label={rule.name}
        checked={on}
        disabled={pending !== null}
        onChange={() => void toggle()}
      />
      <div className="rule-name">
        <span>{rule.name}</span>
        <span className="sev">{SEVERITY_LABEL[rule.severity]}</span>
      </div>
      <button className="compact" aria-label={`Edit ${rule.name}`} onClick={onEdit}>
        Edit
      </button>
      <div className="rule-meta">
        <span>
          {rule.modality === "visual" ? <EyeIcon /> : <MicIcon />}{" "}
          {rule.modality === "audio"
            ? "listens · cloud"
            : rule.confirmInCloud
              ? "looks · on-device, cloud confirms"
              : "looks · on-device"}
        </span>
        <span>{describeSources(rule.sources, rule.modality, sources)}</span>
        <span>{describeActions(rule.actions, uploads)}</span>
      </div>
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
    </li>
  );
}
