import { useEffect, useState, type FormEvent } from "react";
import { db, storage } from "../../firebase/app";
import type { SoundPlayer, SoundRef } from "../../actions/player";
import {
  deleteSound as deleteSoundFn,
  uploadSound as uploadSoundFn,
  validateSoundUpload,
  watchSounds as watchSoundsFn,
  type SoundDoc,
} from "../../actions/soundsRepo";
import { BUILTIN_SOUNDS } from "../../rules/model";

export type SoundsRepo = {
  watch: (hid: string, cb: (s: SoundDoc[]) => void) => () => void;
  upload: (hid: string, uid: string, file: File, name: string) => Promise<string>;
  remove: (hid: string, id: string) => Promise<void>;
};

export const firebaseSoundsRepo: SoundsRepo = {
  watch: (hid, cb) => watchSoundsFn(db, hid, cb),
  upload: (hid, uid, file, name) => uploadSoundFn(db, storage, hid, uid, file, name),
  remove: (hid, id) => deleteSoundFn(db, storage, hid, id),
};

const label = (s: string) => s[0].toUpperCase() + s.slice(1);
const kb = (n: number) => `${Math.max(1, Math.round(n / 1024))} KB`;

/** Uploaded sounds for this household (live), shared by the Sounds and Test actions panels. */
export function useSounds(hid: string, repo: SoundsRepo = firebaseSoundsRepo): SoundDoc[] {
  const [sounds, setSounds] = useState<SoundDoc[]>([]);
  useEffect(() => repo.watch(hid, setSounds), [hid, repo]);
  return sounds;
}

/** Hub sound library: built-ins and uploads, with preview, upload and delete (primary only). */
export function SoundsPanel({
  hid,
  uid,
  canEdit,
  player,
  resolve,
  repo = firebaseSoundsRepo,
  onClose,
}: {
  hid: string;
  uid: string;
  canEdit: boolean;
  player: SoundPlayer;
  resolve: (id: string) => Promise<SoundRef>;
  repo?: SoundsRepo;
  onClose?: () => void;
}) {
  const sounds = useSounds(hid, repo);
  const [name, setName] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  /** Bumped after an upload to remount (clear) the uncontrolled file input. */
  const [fileKey, setFileKey] = useState(0);

  const preview = async (id: string) => {
    setNote(null);
    try {
      await player.unlock().catch(() => {});
      const r = await player.play(await resolve(id));
      if (r.result === "blocked") setNote("Sound is off in this tab.");
    } catch (e) {
      setNote(`Couldn't play it: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    if (!file) {
      setErrors(["Pick an audio file (MP3, WAV, OGG, WebM, M4A or AAC)."]);
      return;
    }
    const errs = validateSoundUpload(file, name);
    setErrors(errs);
    if (errs.length) return;
    setBusy(true);
    try {
      await repo.upload(hid, uid, file, name);
      setName("");
      setFile(null);
      setFileKey((k) => k + 1);
      setNote(`Uploaded "${name.trim()}".`);
    } catch (e) {
      setErrors([`Upload failed: ${e instanceof Error ? e.message : String(e)}`]);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (s: SoundDoc) => {
    try {
      await repo.remove(hid, s.id);
    } catch (e) {
      setNote(`Couldn't delete "${s.name}": ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  return (
    <section className="hub-panel" aria-label="Sounds">
      <div className="hub-section-head">
        <h2>Sounds</h2>
        <span className="spacer" />
        {onClose && (
          <button className="link" onClick={onClose}>
            Close
          </button>
        )}
      </div>
      <ul className="sound-list">
        {BUILTIN_SOUNDS.map((s) => (
          <li key={s}>
            <button aria-label={`Preview ${label(s)}`} onClick={() => void preview(s)}>
              ▶
            </button>{" "}
            {label(s)} <span className="muted small">built-in</span>
          </li>
        ))}
        {sounds.map((s) => (
          <li key={s.id}>
            <button aria-label={`Preview ${s.name}`} onClick={() => void preview(s.id)}>
              ▶
            </button>{" "}
            {s.name} <span className="muted small">{kb(s.size)}</span>
            {canEdit && (
              <button className="link" onClick={() => void remove(s)}>
                Delete
              </button>
            )}
          </li>
        ))}
      </ul>
      {canEdit && (
        <form className="sound-upload" onSubmit={(e) => void submit(e)}>
          <label>
            Name <input name="soundName" autoComplete="off" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
          </label>
          <label>
            File{" "}
            <input
              key={fileKey}
              type="file"
              accept="audio/*"
              onChange={(e) => {
                const f = e.target.files?.[0] ?? null;
                setFile(f);
                setErrors(f ? validateSoundUpload(f, name || "x") : []);
              }}
            />
          </label>
          {file && (
            <span className="muted small">
              {file.type || "unknown type"}, {kb(file.size)}
            </span>
          )}
          <button type="submit" disabled={busy}>
            {busy ? "Uploading…" : "Upload sound"}
          </button>
        </form>
      )}
      {errors.map((e) => (
        <p key={e} className="banner error">
          {e}
        </p>
      ))}
      {note && <p className="muted small">{note}</p>}
    </section>
  );
}
