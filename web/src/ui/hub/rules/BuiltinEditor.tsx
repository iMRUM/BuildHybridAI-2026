import { useEffect, useState } from "react";
import type { SoundDoc } from "../../../actions/soundsRepo";
import type { BuiltinOverride, BuiltinRule, Source } from "../../../rules/model";
import { ActionsPicker } from "./ActionsPicker";
import { cooldownError } from "./draft";
import type { RulesRepo } from "./rulesRepoPort";
import { SourcesPicker } from "./SourcesPicker";
import { SEVERITY_LABEL } from "./severity";

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** A built-in: sources, actions and cooldown are editable; it can be reset, never deleted. */
export function BuiltinEditor({
  rule,
  repo,
  sources,
  uploads,
  onPreview,
  onPreviewSpeak,
  onUpload,
  onRemoveSound,
  onDone,
  onDirty,
  onRemove,
}: {
  rule: BuiltinRule;
  repo: RulesRepo;
  sources: Source[];
  uploads: SoundDoc[];
  onPreview?: (sound: string) => void;
  onPreviewSpeak?: (text: string) => void;
  onUpload?: (file: File, name: string) => Promise<string>;
  onRemoveSound?: (id: string) => Promise<void>;
  onDone: () => void;
  /** Tells the drawer whether leaving now would lose changes (P43). */
  onDirty?: (dirty: boolean) => void;
  /** P78: take this rule out of "Your rules", back into the rules collection. */
  onRemove?: () => void;
}) {
  const [sel, setSel] = useState(rule.sources);
  const [actions, setActions] = useState(rule.actions);
  const [cooldown, setCooldown] = useState(String(rule.cooldownSec));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cdError = cooldownError(cooldown);

  const patch: Omit<BuiltinOverride, "kind"> = {};
  if (!same(sel, rule.sources)) patch.sources = sel;
  if (!same(actions, rule.actions)) patch.actions = actions;
  if (!cdError && Number(cooldown) !== rule.cooldownSec) patch.cooldownSec = Number(cooldown);
  const dirty = Object.keys(patch).length > 0;
  const unsaved = dirty || cooldown !== String(rule.cooldownSec);
  useEffect(() => onDirty?.(unsaved), [unsaved, onDirty]);

  const run = async (op: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await op();
      onDone();
    } catch (e) {
      setError(`Couldn't save: ${msg(e)}`);
      setBusy(false);
    }
  };

  return (
    <div className="rule-form">
      <div className="field">
        <span className="field-label">Watches for</span>
        <p className="readonly">{rule.detect}</p>
        <p className="field-hint">
          From the rules collection · <span className={`sev sev-${rule.severity}`}>{SEVERITY_LABEL[rule.severity]}</span> ·{" "}
          {rule.modality === "visual" ? "checked on-device, confirmed in the cloud" : "checked in the cloud"}
        </p>
      </div>
      <fieldset className="field">
        <legend>Where</legend>
        <SourcesPicker modality={rule.modality} sources={sources} value={sel} onChange={setSel} />
      </fieldset>
      <fieldset className="field">
        <legend>Then</legend>
        <ActionsPicker value={actions} onChange={setActions} uploads={uploads} onPreview={onPreview} onPreviewSpeak={onPreviewSpeak} onUpload={onUpload} onRemoveSound={onRemoveSound} />
      </fieldset>
      <div className="field">
        <label htmlFor="builtin-cooldown">Cooldown (seconds)</label>
        <input name="cooldownSec" inputMode="numeric" autoComplete="off"
          id="builtin-cooldown"
          type="number"
          min={0}
          value={cooldown}
          aria-invalid={cdError ? true : undefined}
          onChange={(e) => setCooldown(e.target.value)}
        />
        <p className="field-hint">How long to wait before this rule can fire again.</p>
        {cdError && <p className="field-error">{cdError}</p>}
      </div>
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      <div className="rule-form-buttons">
        <button className="primary" disabled={busy || !dirty || !!cdError} onClick={() => void run(() => repo.setBuiltinOverride(rule.id, patch))}>
          Save
        </button>
        <button disabled={busy} onClick={onDone}>
          Cancel
        </button>
        <span className="spacer" />
        <button className="link" disabled={busy} onClick={() => void run(() => repo.resetBuiltinOverride(rule.id))}>
          Reset to defaults
        </button>
        {onRemove && (
          <button className="link danger" disabled={busy} onClick={onRemove}>
            Remove from my rules
          </button>
        )}
      </div>
    </div>
  );
}
