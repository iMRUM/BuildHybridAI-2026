import { useState, type ReactNode } from "react";
import type { SoundDoc } from "../../../actions/soundsRepo";
import {
  MAX_DETECT,
  SEVERITIES,
  type CustomRule,
  type CustomRuleInput,
  type Modality,
  type Severity,
  type Source,
} from "../../../rules/model";
import { EyeIcon, MicIcon } from "../../shell/icons";
import { ActionsPicker } from "./ActionsPicker";
import { cooldownError, fieldErrors, nameFromDetect, newDraft } from "./draft";
import type { RulesRepo } from "./rulesRepoPort";
import { SourcesPicker } from "./SourcesPicker";

const KEYS = ["name", "detect", "modality", "sources", "severity", "actions", "cooldownSec", "confirmInCloud", "enabled"] as const;
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function toInput(r: CustomRule): CustomRuleInput {
  const out = {} as Record<string, unknown>;
  for (const k of KEYS) out[k] = r[k];
  return out as CustomRuleInput;
}

/** A custom rule: one sentence, look or listen, where, then what. Create, edit or delete. */
export function CustomEditor({
  rule,
  repo,
  sources,
  uploads,
  testSlot,
  onPreview,
  onPreviewSpeak,
  onDone,
}: {
  rule: CustomRule | null;
  repo: RulesRepo;
  sources: Source[];
  uploads: SoundDoc[];
  testSlot?: (draft: CustomRuleInput) => ReactNode;
  onPreview?: (sound: string) => void;
  onPreviewSpeak?: (text: string) => void;
  onDone: () => void;
}) {
  const initial = rule ? toInput(rule) : newDraft();
  const [d, setD] = useState<CustomRuleInput>(initial);
  // A new rule's name follows the sentence until the user types their own.
  const [nameTouched, setNameTouched] = useState(rule !== null);
  const [cooldown, setCooldown] = useState(String(initial.cooldownSec));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  const cdError = cooldownError(cooldown);
  const draft: CustomRuleInput = { ...d, cooldownSec: cdError ? d.cooldownSec : Number(cooldown) };
  const errs = fieldErrors(draft);
  const valid = Object.keys(errs).length === 0 && !cdError;
  const patch: Partial<CustomRuleInput> = {};
  if (rule) for (const k of KEYS) if (!same(draft[k], initial[k])) (patch as Record<string, unknown>)[k] = draft[k];
  const canSave = valid && !busy && (rule === null || Object.keys(patch).length > 0);

  const set = (p: Partial<CustomRuleInput>) => setD((x) => ({ ...x, ...p }));
  const setDetect = (detect: string) => set(nameTouched ? { detect } : { detect, name: nameFromDetect(detect) });
  // Camera ids are meaningless for a mic rule (and vice versa): start again from "all".
  const setModality = (modality: Modality) => set(modality === d.modality ? {} : { modality, sources: "all" });

  const run = async (op: () => Promise<unknown>, verb: string) => {
    setBusy(true);
    setError(null);
    try {
      await op();
      onDone();
    } catch (e) {
      setError(`Couldn't ${verb}: ${msg(e)}`);
      setBusy(false);
    }
  };
  const save = () => run(() => (rule ? repo.updateCustomRule(rule.id, patch) : repo.createCustomRule(draft)), "save");

  // Errors only show once the user has typed something, so a blank new form isn't a wall of red.
  const show = (k: keyof typeof errs) => (d.detect !== "" || rule ? errs[k] : undefined);

  return (
    <div className="rule-form">
      <div className="field">
        <label htmlFor="rule-detect">What should Hearthguard watch for?</label>
        <textarea
          id="rule-detect"
          maxLength={MAX_DETECT}
          placeholder="A cat on the kitchen counter"
          value={d.detect}
          aria-invalid={show("detect") ? true : undefined}
          onChange={(e) => setDetect(e.target.value)}
        />
        <p className="field-hint counter">
          {d.detect.length}/{MAX_DETECT}
        </p>
        {show("detect") && <p className="field-error">{show("detect")}</p>}
      </div>

      <fieldset className="field">
        <legend>Look or listen</legend>
        <div className="segmented">
          <label>
            <input type="radio" name="modality" checked={d.modality === "visual"} onChange={() => setModality("visual")} />
            <EyeIcon width={16} height={16} /> Look
          </label>
          <label>
            <input type="radio" name="modality" checked={d.modality === "audio"} onChange={() => setModality("audio")} />
            <MicIcon width={16} height={16} /> Listen
          </label>
        </div>
        <p className="field-hint">
          {d.modality === "visual"
            ? "Cameras are checked on this laptop by Gemini Nano. Frames stay home."
            : "Sounds are checked in the cloud when a mic hears something."}
        </p>
      </fieldset>

      <div className="field">
        <label htmlFor="rule-name">Name</label>
        <input
          id="rule-name"
          value={d.name}
          aria-invalid={show("name") ? true : undefined}
          onChange={(e) => {
            setNameTouched(true);
            set({ name: e.target.value });
          }}
        />
        {show("name") && <p className="field-error">{show("name")}</p>}
      </div>

      <fieldset className="field">
        <legend>Where</legend>
        <SourcesPicker modality={d.modality} sources={sources} value={d.sources} onChange={(sources) => set({ sources })} />
      </fieldset>

      <fieldset className="field">
        <legend>Then</legend>
        <ActionsPicker value={d.actions} onChange={(actions) => set({ actions })} uploads={uploads} onPreview={onPreview} onPreviewSpeak={onPreviewSpeak} />
        {errs.actions && <p className="field-error">{errs.actions}</p>}
      </fieldset>

      <div className="rule-form-more">
        <div className="field">
          <label htmlFor="rule-severity">Severity</label>
          <select id="rule-severity" value={d.severity} onChange={(e) => set({ severity: e.target.value as Severity })}>
            {SEVERITIES.map((s) => (
              <option key={s} value={s}>
                {s[0].toUpperCase() + s.slice(1)}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="rule-cooldown">Cooldown (seconds)</label>
          <input
            id="rule-cooldown"
            type="number"
            min={0}
            value={cooldown}
            aria-invalid={cdError ? true : undefined}
            onChange={(e) => setCooldown(e.target.value)}
          />
          {cdError && <p className="field-error">{cdError}</p>}
        </div>
      </div>
      <div className="rule-form-toggles">
        <label>
          <input
            type="checkbox"
            role="switch"
            className="switch"
            checked={d.confirmInCloud}
            onChange={(e) => set({ confirmInCloud: e.target.checked })}
          />
          Double-check in the cloud before acting
        </label>
        <label>
          <input type="checkbox" role="switch" className="switch" checked={d.enabled} onChange={(e) => set({ enabled: e.target.checked })} />
          Enabled
        </label>
      </div>

      {d.modality === "visual" ? (
        testSlot?.(draft)
      ) : (
        <p className="readonly">
          Sound rules are checked in the cloud when a sound trigger fires. Save the rule and play the sound near a mic to try it.
        </p>
      )}

      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      <div className="rule-form-buttons">
        <button className="primary" disabled={!canSave} onClick={() => void save()}>
          Save rule
        </button>
        <button disabled={busy} onClick={onDone}>
          Cancel
        </button>
        <span className="spacer" />
        {rule && !confirming && (
          <button className="danger" disabled={busy} onClick={() => setConfirming(true)}>
            Delete rule
          </button>
        )}
      </div>
      {rule && confirming && (
        <div className="confirm-delete banner error">
          <span>Delete “{rule.name}”?</span>
          <button className="danger solid compact" disabled={busy} onClick={() => void run(() => repo.deleteCustomRule(rule.id), "delete")}>
            Delete
          </button>
          <button className="compact" disabled={busy} onClick={() => setConfirming(false)}>
            Keep
          </button>
        </div>
      )}
    </div>
  );
}
