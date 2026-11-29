import { useEffect, useState, type ReactNode } from "react";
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
import { describeActions, describeSources } from "./describe";
import { SEVERITY_LABEL } from "./severity";
import { failMessage, type WriteResult } from "./writeRule";
import { useLiveExample, type LiveExampleSource } from "./useLiveExample";
import { MAX_SENTENCE_CHARS } from "../../../inference/text/rulePrompt";

// The rule writer always asks a model; "log" (digest only) is listed for completeness.
const DRAFTED = { device: "Drafted on this laptop.", cloud: "Drafted in the cloud.", unknown: "Drafted.", log: "Drafted." } as const;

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
  writer,
  onPreviewSpeak,
  onUpload,
  onRemoveSound,
  onDone,
  onDirty,
  liveExample,
}: {
  rule: CustomRule | null;
  repo: RulesRepo;
  sources: Source[];
  uploads: SoundDoc[];
  testSlot?: (draft: CustomRuleInput) => ReactNode;
  onPreview?: (sound: string) => void;
  /** Plain-English rule writer (P37): turns a sentence into a draft. New rules only. */
  writer?: (sentence: string) => Promise<WriteResult>;
  onPreviewSpeak?: (text: string) => void;
  onUpload?: (file: File, name: string) => Promise<string>;
  onRemoveSound?: (id: string) => Promise<void>;
  onDone: () => void;
  /** Tells the drawer whether leaving now would lose changes (P43). */
  onDirty?: (dirty: boolean) => void;
  /** P85: what a camera sees now (on-device), for the new-rule box's example. */
  liveExample?: LiveExampleSource;
}) {
  const initial = rule ? toInput(rule) : newDraft();
  const [d, setD] = useState<CustomRuleInput>(initial);
  // A new rule's name follows the sentence until the user types their own.
  const [nameTouched, setNameTouched] = useState(rule !== null);
  const [cooldown, setCooldown] = useState(String(initial.cooldownSec));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [describe, setDescribe] = useState("");
  const [writing, setWriting] = useState(false);
  const [written, setWritten] = useState<{ ok: true; text: string; notes: string[] } | { ok: false; text: string } | null>(null);
  const example = useLiveExample(rule === null && writer ? liveExample : undefined, describe === "");

  const cdError = cooldownError(cooldown);
  const draft: CustomRuleInput = { ...d, cooldownSec: cdError ? d.cooldownSec : Number(cooldown) };
  const errs = fieldErrors(draft);
  const valid = Object.keys(errs).length === 0 && !cdError;
  const patch: Partial<CustomRuleInput> = {};
  if (rule) for (const k of KEYS) if (!same(draft[k], initial[k])) (patch as Record<string, unknown>)[k] = draft[k];
  const canSave = valid && !busy && (rule === null || Object.keys(patch).length > 0);
  const dirty = KEYS.some((k) => !same(draft[k], initial[k])) || cooldown !== String(initial.cooldownSec) || describe.trim() !== "";
  useEffect(() => onDirty?.(dirty), [dirty, onDirty]);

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

  const write = async () => {
    if (!writer || writing || !describe.trim()) return;
    setWriting(true);
    setWritten(null);
    try {
      const r = await writer(describe.trim());
      if (r.ok) {
        setD(r.draft);
        setCooldown(String(r.draft.cooldownSec));
        setNameTouched(false);
        setWritten({ ok: true, text: `${DRAFTED[r.source]} Check it, then save.`, notes: r.notes });
      } else setWritten({ ok: false, text: r.message });
    } catch (e) {
      setWritten({ ok: false, text: failMessage(msg(e)) });
    } finally {
      setWriting(false);
    }
  };

  // P78 (decision 5): a new rule with a writer starts from one box; Gemini's draft comes back as a rule card
  // to save or test, and the full form waits, folded, under "Change the details".
  const folded = rule === null && !!writer;
  const card = folded && written?.ok === true;

  // Errors only show once the user has typed something, so a blank new form isn't a wall of red.
  const show = (k: keyof typeof errs) => (d.detect !== "" || rule ? errs[k] : undefined);

  return (
    <div className="rule-form">
      {rule === null && writer && (
        <div className="field rule-describe">
          <label htmlFor="rule-describe">What should Hearthguard watch for?</label>
          <textarea name="describe" autoComplete="off"
            id="rule-describe"
            maxLength={MAX_SENTENCE_CHARS}
            placeholder={example}
            value={describe}
            onChange={(e) => setDescribe(e.target.value)}
          />
          <div className="rule-describe-row">
            <button type="button" disabled={writing || !describe.trim()} onClick={() => void write()}>
              {writing ? "Writing…" : "Write it for me"}
            </button>
          </div>
          {written?.ok && (
            <div role="status" className="field-hint">
              <p>{written.text}</p>
              {written.notes.map((n) => (
                <p key={n}>{n}</p>
              ))}
            </div>
          )}
          {card && (
            <section className="rule-card" aria-labelledby="rule-card-name">
              <h4 id="rule-card-name">{draft.name}</h4>
              <p>{`When ${lowerFirst(draft.detect)} · ${describeSources(draft.sources, draft.modality, sources)} → ${describeActions(draft.actions, uploads)}`}</p>
              <p className="rule-card-meta">
                {draft.modality === "audio" ? (
                  <span className="badge where-badge where-cloud">Cloud (sound)</span>
                ) : (
                  <span className="badge where-badge where-device">On this laptop</span>
                )}
                <span className={`sev sev-${draft.severity}`}>{SEVERITY_LABEL[draft.severity]}</span>
              </p>
              <div className="rule-form-buttons">
                <button className="primary" disabled={!canSave} onClick={() => void save()}>
                  Save rule
                </button>
              </div>
              {draft.modality === "visual" && testSlot?.(draft)}
            </section>
          )}
          {written && !written.ok && (
            <p className="field-error" role="alert">
              {written.text}
            </p>
          )}
        </div>
      )}
      <Fold folded={folded}>
      <div className="field">
        <label htmlFor="rule-detect">{folded ? "What it looks or listens for" : "What should Hearthguard watch for?"}</label>
        <textarea name="detect" autoComplete="off"
          id="rule-detect"
          maxLength={MAX_DETECT}
          placeholder="A cat on the kitchen counter…"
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
            ? <span translate="no">Cameras are checked on this laptop by Gemini Nano. Frames stay home.</span>
            : "Sounds are checked in the cloud when a mic hears something."}
        </p>
      </fieldset>

      <div className="field">
        <label htmlFor="rule-name">Name</label>
        <input name="ruleName" autoComplete="off"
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
        <ActionsPicker value={d.actions} onChange={(actions) => set({ actions })} uploads={uploads} onPreview={onPreview} onPreviewSpeak={onPreviewSpeak} onUpload={onUpload} onRemoveSound={onRemoveSound} />
        {errs.actions && <p className="field-error">{errs.actions}</p>}
      </fieldset>

      <div className="rule-form-more">
        <div className="field">
          <label htmlFor="rule-severity">Severity</label>
          <select name="severity" autoComplete="off" id="rule-severity" value={d.severity} onChange={(e) => set({ severity: e.target.value as Severity })}>
            {SEVERITIES.map((s) => (
              <option key={s} value={s}>
                {s[0].toUpperCase() + s.slice(1)}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="rule-cooldown">Cooldown (seconds)</label>
          <input name="cooldownSec" inputMode="numeric" autoComplete="off"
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

      </Fold>

      {card ? null : d.modality === "visual" ? (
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
        {!card && (
        <button className="primary" disabled={!canSave} onClick={() => void save()}>
          Save rule
        </button>
        )}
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

const lowerFirst = (t: string) => (t ? t[0].toLowerCase() + t.slice(1) : t);

/** The full form, folded under "Change the details" for a new rule started from the writer. */
function Fold({ folded, children }: { folded: boolean; children: ReactNode }) {
  if (!folded) return <>{children}</>;
  return (
    <details className="rule-details">
      <summary>Change the details</summary>
      <div className="rule-form">{children}</div>
    </details>
  );
}
