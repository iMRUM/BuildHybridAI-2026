// This household's uploaded sounds (P34), live. P78: the hub has no Sounds panel any more; sounds are
// picked, uploaded and deleted inside a rule's actions (decision 6b).
import { useEffect, useState } from "react";
import { db, storage } from "../../firebase/app";
import {
  deleteSound as deleteSoundFn,
  uploadSound as uploadSoundFn,
  watchSounds as watchSoundsFn,
  type SoundDoc,
} from "../../actions/soundsRepo";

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

/** Uploaded sounds for this household (live), for the rule editor and the Test actions panel. */
export function useSounds(hid: string, repo: SoundsRepo = firebaseSoundsRepo): SoundDoc[] {
  const [sounds, setSounds] = useState<SoundDoc[]>([]);
  useEffect(() => repo.watch(hid, setSounds), [hid, repo]);
  return sounds;
}
