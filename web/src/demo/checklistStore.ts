// P38: whether a guest skipped or finished the "What to watch" checklist. Keyed by uid, so "Restart the demo"
// (a new guest) shows it again. A storage that throws only loses the memory across reloads.
import { useCallback, useState } from "react";

export type ChecklistStatus = "open" | "skipped" | "done";

const key = (uid: string) => `hearthguard.p38.checklist.${uid}`;

function read(storage: Storage | undefined, uid: string): ChecklistStatus {
  try {
    const v = storage?.getItem(key(uid));
    return v === "skipped" || v === "done" ? v : "open";
  } catch {
    return "open";
  }
}

export function useChecklistStatus(
  uid: string,
  storage: Storage | undefined = globalThis.localStorage,
): [ChecklistStatus, (s: ChecklistStatus) => void] {
  const [state, setState] = useState(() => ({ uid, status: read(storage, uid) }));
  const status = state.uid === uid ? state.status : read(storage, uid);
  const set = useCallback(
    (s: ChecklistStatus) => {
      setState({ uid, status: s });
      try {
        storage?.setItem(key(uid), s);
      } catch {
        // Memory only for this visit.
      }
    },
    [storage, uid],
  );
  return [status, set];
}
