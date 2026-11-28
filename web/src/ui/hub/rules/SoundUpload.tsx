// "Upload a sound…" inside a rule's actions (P78, decision 6b): sounds are only seen where a rule uses
// them. Same checks and messages as the old hub Sounds panel; the new sound becomes the rule's pick.
import { useState, type FormEvent } from "react";
import { validateSoundUpload } from "../../../actions/soundsRepo";

export function SoundUpload({ onUpload, onUploaded }: { onUpload: (file: File, name: string) => Promise<string>; onUploaded: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [name, setName] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  if (!open)
    return (
      <button type="button" className="compact" onClick={() => setOpen(true)}>
        Upload a sound…
      </button>
    );

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!file) return setErrors(["Pick an audio file (MP3, WAV, OGG, WebM, M4A or AAC)."]);
    const errs = validateSoundUpload(file, name);
    setErrors(errs);
    if (errs.length) return;
    setBusy(true);
    try {
      const id = await onUpload(file, name.trim());
      onUploaded(id);
      setOpen(false);
      setFile(null);
      setName("");
    } catch (err) {
      setErrors([`Upload failed: ${err instanceof Error ? err.message : String(err)}`]);
    } finally {
      setBusy(false);
    }
  };

  // Not a <form>: the rule editor around it isn't one either, and Enter must not save the rule.
  return (
    <div className="sound-upload" role="group" aria-label="Upload a sound">
      <label>
        Sound file
        <input type="file" accept="audio/*" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      </label>
      <label>
        Sound name
        <input name="soundName" autoComplete="off" value={name} maxLength={40} placeholder="Doorbell…" onChange={(e) => setName(e.target.value)} />
      </label>
      <button type="button" className="compact primary" disabled={busy} onClick={() => void submit()}>
        {busy ? "Uploading…" : "Upload"}
      </button>
      <button type="button" className="compact" onClick={() => setOpen(false)}>
        Cancel
      </button>
      {errors.map((m) => (
        <p key={m} className="field-error" role="alert">
          {m}
        </p>
      ))}
    </div>
  );
}
