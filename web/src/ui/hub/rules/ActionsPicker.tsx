import { useState } from "react";
import { SoundUpload } from "./SoundUpload";
import type { SoundDoc } from "../../../actions/soundsRepo";
import { BUILTIN_SOUNDS, MAX_ACTIONS, MAX_SPEAK, SOUND_TARGETS, type Action, type SoundTarget } from "../../../rules/model";
import { TARGET_LONG } from "./describe";

type Flag = "push" | "siren" | "escalate";
const label = (s: string) => s[0].toUpperCase() + s.slice(1);

/** Push / siren / escalate checkboxes plus repeatable sound and spoken-phrase rows. Escalate needs push. */
export function ActionsPicker({
  value,
  onChange,
  uploads,
  onPreview,
  onPreviewSpeak,
  onUpload,
  onRemoveSound,
}: {
  value: Action[];
  onChange: (a: Action[]) => void;
  uploads: SoundDoc[];
  onPreview?: (sound: string) => void;
  onPreviewSpeak?: (text: string) => void;
  /** P78: upload a sound from here (the hub has no Sounds panel); resolves to the new sound's id. */
  onUpload?: (file: File, name: string) => Promise<string>;
  /** P78: delete an uploaded sound. */
  onRemoveSound?: (id: string) => Promise<void>;
}) {
  const has = (t: Flag) => value.some((a) => a.type === t);
  const toggle = (t: Flag) => {
    if (has(t)) {
      // Escalation without a first alert would page the backups for something nobody was told about.
      const drop = t === "push" ? ["push", "escalate"] : [t];
      onChange(value.filter((a) => !drop.includes(a.type)));
    } else onChange([...value, { type: t }]);
  };
  const sounds = value.flatMap((a, i) => (a.type === "sound" ? [{ a, i }] : []));
  const phrases = value.flatMap((a, i) => (a.type === "speak" ? [{ a, i }] : []));
  const setAt = (i: number, a: Action) => onChange(value.map((x, j) => (j === i ? a : x)));
  const full = value.length >= MAX_ACTIONS;

  const flag = (t: Flag, text: string, hint?: string, disabled = false) => (
    <label className="action-flag">
      <input type="checkbox" checked={has(t)} onChange={() => toggle(t)} disabled={disabled || (!has(t) && full)} />
      <span>
        {text}
        {hint && <span className="field-hint"> {hint}</span>}
      </span>
    </label>
  );

  return (
    <div className="actions-picker">
      {flag("push", "Push to phones")}
      {flag("siren", "Siren on the hub")}
      {flag("escalate", "Escalate to backup contacts", "if nobody responds in time", !has("push"))}
      {sounds.map(({ a, i }, n) => (
        <fieldset key={i} className="sound-row" aria-label={`Sound ${n + 1}`}>
          <select name="sound" autoComplete="off"
              aria-label="Sound"
              value={a.sound}
              onChange={(e) => setAt(i, { ...a, sound: e.target.value })}
            >
              <optgroup label="Collection">
                {BUILTIN_SOUNDS.map((s) => (
                  <option key={s} value={s}>
                    {label(s)}
                  </option>
                ))}
              </optgroup>
              {uploads.length > 0 && (
                <optgroup label="Uploaded">
                  {uploads.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </optgroup>
              )}
          </select>
          <span className="muted small">on</span>
          <select name="playOn" autoComplete="off" aria-label="Play on" value={a.on} onChange={(e) => setAt(i, { ...a, on: e.target.value as SoundTarget })}>
            {SOUND_TARGETS.map((t) => (
              <option key={t} value={t}>
                {TARGET_LONG[t]}
              </option>
            ))}
          </select>
          {onPreview && (
            <button type="button" className="icon" aria-label="Preview sound" onClick={() => onPreview(a.sound)}>
              ▶
            </button>
          )}
          {onRemoveSound && uploads.some((u) => u.id === a.sound) && (
            <DeleteSound
              name={uploads.find((u) => u.id === a.sound)!.name}
              onDelete={() => onRemoveSound(a.sound).then(() => setAt(i, { ...a, sound: "bark" }))}
            />
          )}
          <button
            type="button"
            className="icon"
            aria-label="Remove sound"
            onClick={() => onChange(value.filter((_, j) => j !== i))}
          >
            ×
          </button>
        </fieldset>
      ))}
      {phrases.map(({ a, i }, n) => (
        <fieldset key={i} className="sound-row" aria-label={`Phrase ${n + 1}`}>
          <input name="phrase" autoComplete="off"
            aria-label="Phrase"
            value={a.text}
            maxLength={MAX_SPEAK}
            placeholder="Off the counter, please…"
            onChange={(e) => setAt(i, { ...a, text: e.target.value })}
          />
          <span className="muted small">on</span>
          <select name="sayOn" autoComplete="off" aria-label="Say on" value={a.on} onChange={(e) => setAt(i, { ...a, on: e.target.value as SoundTarget })}>
            {SOUND_TARGETS.map((t) => (
              <option key={t} value={t}>
                {TARGET_LONG[t]}
              </option>
            ))}
          </select>
          {onPreviewSpeak && (
            <button
              type="button"
              className="icon"
              aria-label="Preview phrase"
              disabled={a.text.trim() === ""}
              onClick={() => onPreviewSpeak(a.text)}
            >
              ▶
            </button>
          )}
          <button
            type="button"
            className="icon"
            aria-label="Remove phrase"
            onClick={() => onChange(value.filter((_, j) => j !== i))}
          >
            ×
          </button>
        </fieldset>
      ))}
      <div>
        <button
          type="button"
          className="compact"
          disabled={full}
          onClick={() => onChange([...value, { type: "sound", sound: "bark", on: "detecting" }])}
        >
          Add sound
        </button>{" "}
        <button
          type="button"
          className="compact"
          disabled={full}
          onClick={() => onChange([...value, { type: "speak", text: "Off the counter!", on: "detecting" }])}
        >
          Add spoken phrase
        </button>{" "}
        {onUpload && !full && (
          <SoundUpload onUpload={onUpload} onUploaded={(id) => onChange([...value, { type: "sound", sound: id, on: "detecting" }])} />
        )}
      </div>
    </div>
  );
}

/**
 * Deleting an uploaded sound removes it for every rule (final review I2), so it asks inline first and
 * says when the delete fails.
 */
function DeleteSound({ name, onDelete }: { name: string; onDelete: () => Promise<void> }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!asking)
    return (
      <>
        <button type="button" className="link small" aria-label={`Delete ${name}`} onClick={() => setAsking(true)}>
          Delete sound
        </button>
        {error && <span className="field-error">{error}</span>}
      </>
    );
  return (
    <span className="delete-sound" role="group" aria-label={`Delete ${name}`}>
      <span>{`Delete ${name} for every rule?`}</span>
      <button
        type="button"
        className="compact danger"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          setError(null);
          onDelete().then(
            () => setAsking(false),
            (e: unknown) => {
              setBusy(false);
              setAsking(false);
              setError(`Couldn't delete ${name}: ${e instanceof Error ? e.message : String(e)}`);
            },
          );
        }}
      >
        Delete
      </button>
      <button type="button" className="compact" onClick={() => setAsking(false)}>
        Keep it
      </button>
    </span>
  );
}
