import { useEffect, useRef, useState, type ReactNode } from "react";
import type { SoundDoc } from "../../../actions/soundsRepo";
import {
  MAX_DETECT,
  MAX_LABEL,
  ruleLabel,
  SEVERITIES,
  type BuiltinRule,
  type CustomRule,
  type CustomRuleInput,
  type Modality,
  type Severity,
  type Source,
} from "../../../rules/model";
import { EyeIcon, MicIcon } from "../../shell/icons";
import { ActionsPicker } from "./ActionsPicker";
import { CooldownChooser, choiceError, choiceFor, choiceSeconds, customChoice, type CooldownChoice } from "./CooldownChooser";
import { fieldErrors, nameFromDetect, newDraft } from "./draft";
import type { RulesRepo } from "./rulesRepoPort";
import { SourcesPicker } from "./SourcesPicker";
import { describeActions, describeSources } from "./describe";
import { SEVERITY_LABEL } from "./severity";
import { UNREACHABLE_MESSAGE, type WriteResult } from "./writeRule";
import { useLiveExample, type LiveExampleSource } from "./useLiveExample";
import { ShuffleIcon, SurpriseCard, useSurprise } from "./SurpriseMe";
import { MAX_SENTENCE_CHARS } from "../../../inference/text/rulePrompt";

// The rule writer always asks a model; "log" (digest only) is listed for completeness.
const DRAFTED = { device: "Drafted on this laptop.", cloud: "Drafted in the cloud.", unknown: "Drafted.", log: "Drafted." } as const;

const KEYS = ["name", "label", "detect", "modality", "sources", "severity", "actions", "cooldownSec", "confirmInCloud", "enabled"] as const;
type Key = (typeof KEYS)[number];
const SENTENCE_LABEL = "What should Hearthguard watch for?";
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
  onCancel,
  onDirty,
  liveExample,
  collection,
  onAddCollection,
}: {
  /** P88 Surprise me: the rules collection's rules this home doesn't use yet, and how to add one. */
  collection?: BuiltinRule[];
  onAddCollection?: (id: string) => Promise<void>;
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
  /** P88: Cancel goes through the drawer's unsaved-changes check. Without it, Cancel is onDone. */
  onCancel?: () => void;
  /** Tells the drawer whether leaving now would lose changes (P43). */
  onDirty?: (dirty: boolean) => void;
  /** P85: what a camera sees now (on-device), for the new-rule box's example. */
  liveExample?: LiveExampleSource;
}) {
  const initial = rule ? toInput(rule) : newDraft();
  const [d, setD] = useState<CustomRuleInput>(initial);
  // A new rule's name follows the sentence until the user types their own.
  const [nameTouched, setNameTouched] = useState(rule !== null);
  // P105: Default (follows the alert type) or a custom duration; the rule stores seconds.
  const [cooldown, setCooldown] = useState<CooldownChoice>(() => choiceFor(initial.cooldownSec, initial.severity));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [describe, setDescribe] = useState("");
  const [writing, setWriting] = useState(false);
  // P88: the last good draft stays on screen through a later failure or a new request.
  const [written, setWritten] = useState<{ text: string; notes: string[]; from: string } | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  // Fields the user changed by hand since the last draft: Generate again keeps them (P88).
  const touched = useRef(new Set<Key>());
  const cardHeading = useRef<HTMLHeadingElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const surprise = useSurprise(collection ?? []);
  const example = useLiveExample(rule === null && writer ? liveExample : undefined, describe === "");

  const cdError = choiceError(cooldown, d.severity);
  const draft: CustomRuleInput = { ...d, cooldownSec: cdError ? d.cooldownSec : (choiceSeconds(cooldown, d.severity) ?? d.cooldownSec) };
  const errs = fieldErrors(draft);
  const valid = Object.keys(errs).length === 0 && !cdError;
  const patch: Partial<CustomRuleInput> = {};
  if (rule) for (const k of KEYS) if (!same(draft[k], initial[k])) (patch as Record<string, unknown>)[k] = draft[k];
  const canSave = valid && !busy && (rule === null || Object.keys(patch).length > 0);
  const dirty = KEYS.some((k) => !same(draft[k], initial[k])) || (cdError !== null && cooldown.mode === "custom") || describe.trim() !== "";
  useEffect(() => onDirty?.(dirty), [dirty, onDirty]);
  useEffect(() => {
    if (written) cardHeading.current?.focus();
  }, [written]);

  /** A change the user made by hand: it survives Generate again. */
  const set = (p: Partial<CustomRuleInput>) => {
    for (const k of Object.keys(p) as Key[]) touched.current.add(k);
    setD((x) => ({ ...x, ...p }));
  };
  const detectPatch = (detect: string): Partial<CustomRuleInput> => (nameTouched ? { detect } : { detect, name: nameFromDetect(detect) });
  const setDetect = (detect: string) => set(detectPatch(detect));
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

  const sentence = describe.trim();
  const write = async () => {
    if (!writer || writing || !sentence) return;
    setWriting(true);
    setFailure(null);
    surprise.clear(); // one card at a time asks for the next step
    let r: WriteResult;
    try {
      r = await writer(sentence);
    } catch (e) {
      console.warn("rule writer:", msg(e));
      r = { ok: false, message: UNREACHABLE_MESSAGE, cause: "unreachable" };
    }
    if (r.ok) {
      // Read the hand edits at landing time (the user may have changed fields while Gemini drafted).
      const kept = touched.current;
      touched.current = new Set();
      const draftIn = r.draft;
      setD((x) => {
        const keep: Partial<CustomRuleInput> = {};
        for (const k of kept) (keep as Record<string, unknown>)[k] = x[k];
        return { ...draftIn, ...keep };
      });
      // P105 review I1: a stated cooldown is Custom even when it equals a default; an unstated one follows Severity.
      if (!kept.has("cooldownSec")) setCooldown(r.cooldownStated ? customChoice(draftIn.cooldownSec) : { mode: "default" });
      setNameTouched(kept.has("name"));
      setWritten({ text: `${DRAFTED[r.source]} Check it, then save.`, notes: r.notes, from: sentence });
    } else {
      setFailure(r.message);
      // The model wasn't reached, or its reply was unusable: the form takes over, with the sentence in it.
      if (r.cause !== "cap") {
        setD((x) => ({ ...x, ...detectPatch(sentence) }));
        setAdvancedOpen(true);
      }
    }
    setWriting(false);
  };

  // P78/P88: a new rule with a writer starts from one box; Gemini's draft comes back as a rule card to save
  // or test, and the full form waits, folded, under "Advanced".
  const folded = rule === null && !!writer;
  const card = folded && written !== null;
  const stale = card && written.from !== sentence;
  const showBottomSave = !folded || advancedOpen;

  // Errors only show once the user has typed something, so a blank new form isn't a wall of red.
  const show = (k: keyof typeof errs) => (d.detect !== "" || rule ? errs[k] : undefined);
  const howChecked =
    d.modality === "visual" ? (
      testSlot?.(draft)
    ) : (
      <p className="readonly">
        Sound rules are checked in the cloud when a sound trigger fires. Save the rule and play the sound near a mic to try it.
      </p>
    );

  return (
    <div className="rule-form">
      {folded && (
        <div className="field rule-describe">
          <label htmlFor="rule-describe">{SENTENCE_LABEL}</label>
          <textarea name="describe" autoComplete="off"
            id="rule-describe"
            ref={box}
            maxLength={MAX_SENTENCE_CHARS}
            placeholder={example}
            value={describe}
            onChange={(e) => setDescribe(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                void write();
              }
            }}
          />
          <div className="rule-describe-row">
            <button
              type="button"
              className={card ? undefined : "primary"}
              disabled={!sentence && !writing}
              aria-disabled={writing ? true : undefined}
              onClick={() => void write()}
            >
              {writing ? "Generating…" : card ? "Generate again" : "Generate"}
            </button>
            {collection && (
              <button
                type="button"
                className="surprise-btn"
                disabled={collection.length === 0}
                aria-describedby={collection.length === 0 ? "surprise-none" : undefined}
                onClick={surprise.next}
              >
                <ShuffleIcon /> Surprise me
              </button>
            )}
          </div>
          {collection && collection.length === 0 && (
            <p id="surprise-none" className="field-hint">
              Every rule in the collection is already in use.
            </p>
          )}
          {surprise.current && onAddCollection && (
            <SurpriseCard
              key={surprise.current.id}
              rule={surprise.current}
              onAdd={onAddCollection}
              onOwn={(text) => {
                setDescribe(text);
                surprise.clear();
                box.current?.focus();
              }}
            />
          )}
          {writing && (
            <p role="status" className="rule-card drafting">
              Gemini is drafting your rule…
            </p>
          )}
          {written && !writing && (
            <div role="status" className="field-hint">
              <p>{written.text}</p>
              {written.notes.map((n) => (
                <p key={n}>{n}</p>
              ))}
            </div>
          )}
          {failure && (
            <p className="field-error" role="alert">
              {failure}
            </p>
          )}
          {card && (
            <section className={`rule-card${stale ? " stale" : ""}`} aria-labelledby="rule-card-name">
              <h4 id="rule-card-name" ref={cardHeading} tabIndex={-1}>
                {draft.name}
              </h4>
              <p>{`When ${lowerFirst(draft.detect)} · ${describeSources(draft.sources, draft.modality, sources)} → ${describeActions(draft.actions, uploads, true)}`}</p>
              <p className="rule-card-meta">
                {draft.modality === "audio" ? (
                  <span className="badge where-badge where-cloud">Cloud (sound)</span>
                ) : (
                  <span className="badge where-badge where-device">On this laptop</span>
                )}
                <span className={`sev sev-${draft.severity}`}>{SEVERITY_LABEL[draft.severity]}</span>
              </p>
              {stale && <p className="rule-card-stale">Out of date. Generate again to update it.</p>}
              {!advancedOpen && (
                <div className="rule-form-buttons">
                  <button className="primary" disabled={!canSave || stale} onClick={() => void save()}>
                    Save rule
                  </button>
                </div>
              )}
              {draft.modality === "visual" && testSlot?.(draft)}
            </section>
          )}
        </div>
      )}
      <Fold folded={folded} open={advancedOpen} onOpen={setAdvancedOpen}>
      <div className="field">
        <label htmlFor="rule-detect">{SENTENCE_LABEL}</label>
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
            ? <span translate="no">Cameras are checked on this laptop by Gemini Nano. Frames stay on your devices unless something is probably wrong.</span>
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

      <div className="field">
        <label htmlFor="rule-label">Short label</label>
        <input name="ruleLabel" autoComplete="off"
          id="rule-label"
          maxLength={MAX_LABEL}
          placeholder={ruleLabel({ name: d.name || "Cat on counter" })}
          value={d.label ?? ""}
          aria-describedby="rule-label-hint"
          onChange={(e) => set({ label: e.target.value })}
        />
        <p id="rule-label-hint" className="field-hint">Shown on camera cards</p>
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
        <CooldownChooser
          severity={d.severity}
          value={cooldown}
          error={cdError}
          onChange={(c) => {
            touched.current.add("cooldownSec");
            setCooldown(c);
          }}
        />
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
        {/* P88: a new rule saves switched on; the switch is for pausing one that exists. */}
        {rule && (
          <label>
            <input type="checkbox" role="switch" className="switch" checked={d.enabled} onChange={(e) => set({ enabled: e.target.checked })} />
            Enabled
          </label>
        )}
      </div>

      {/* P88: in the folded form, the test panel waits until there is a sentence to test. */}
      {folded && !card && d.detect.trim() !== "" && howChecked}
      </Fold>

      {!folded && howChecked}

      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      <div className="rule-form-buttons">
        {showBottomSave && (
        <button className="primary" disabled={!canSave || stale} onClick={() => void save()}>
          Save rule
        </button>
        )}
        <button disabled={busy} onClick={onCancel ?? onDone}>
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

/** The full form, folded under "Advanced" for a new rule started from the writer (P88: opens itself on a failure). */
function Fold({ folded, open, onOpen, children }: { folded: boolean; open: boolean; onOpen: (open: boolean) => void; children: ReactNode }) {
  if (!folded) return <>{children}</>;
  return (
    <details className="rule-details" open={open} onToggle={(e) => onOpen(e.currentTarget.open)}>
      <summary>Advanced</summary>
      <div className="rule-form">{children}</div>
    </details>
  );
}
