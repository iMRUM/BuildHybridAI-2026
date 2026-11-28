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
  cameras = "laptop",
}: {
  /** Where camera rules run right now: without Gemini Nano they are paused or checked in the cloud. */
  cameras?: "laptop" | "cloud" | "paused";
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
      <button className="rule-open" aria-label={`Edit ${rule.name}`} onClick={onEdit}>
        <span className="rule-name">
          <span>{rule.name}</span>
          <span className="sev">{SEVERITY_LABEL[rule.severity]}</span>
          {rule.kind === "custom" && <span className="rule-tag">custom</span>}
        </span>
        <span className="rule-meta">
          <span className="rule-where">
            {rule.modality === "visual" ? <EyeIcon /> : <MicIcon />}
            {rule.modality === "audio" ? (
              <span className="badge where-badge where-cloud">Cloud (sound)</span>
            ) : cameras === "paused" ? (
              <span className="badge where-badge where-paused">Paused: no Gemini Nano</span>
            ) : cameras === "cloud" ? (
              <span className="badge where-badge where-cloud">In the cloud (no Gemini Nano)</span>
            ) : (
              <>
                <span className="badge where-badge where-device">On this laptop</span>
                {rule.confirmInCloud && (
                  <>
                    <span aria-hidden="true">→</span>
                    <span className="badge where-badge where-cloud">Cloud confirms</span>
                  </>
                )}
              </>
            )}
          </span>
          <span>{describeSources(rule.sources, rule.modality, sources)}</span>
          <span>{describeActions(rule.actions, uploads)}</span>
        </span>
      </button>
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
    </li>
  );
}
