// P72: the per-tile "Show boxes" switch. A display preference of this laptop, so it lives in
// localStorage (off by default); if storage throws it still works in memory for the session.
import { useCallback, useState } from "react";

export const boxKey = (sourceId: string) => `hearthguard.boxes.${sourceId}`;

const defaultStorage = (): Storage | undefined => {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
};

function read(sourceId: string, storage: Storage | undefined): boolean {
  try {
    return storage?.getItem(boxKey(sourceId)) === "1";
  } catch {
    return false;
  }
}

export function useBoxToggle(sourceId: string, storage: Storage | undefined = defaultStorage()): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(() => read(sourceId, storage));
  const set = useCallback(
    (next: boolean) => {
      setOn(next);
      try {
        if (next) storage?.setItem(boxKey(sourceId), "1");
        else storage?.removeItem(boxKey(sourceId));
      } catch {
        // Private mode or a full quota: keep the in-memory state.
      }
    },
    [sourceId, storage],
  );
  return [on, set];
}
