export type Mode = "hub" | "node" | "alerts";

export const MODES: readonly { mode: Mode; path: string; label: string; blurb: string }[] = [
  { mode: "hub", path: "/hub", label: "Hub", blurb: "This laptop watches the cameras" },
  { mode: "node", path: "/node", label: "Camera", blurb: "This phone is a camera for the hub" },
  { mode: "alerts", path: "/alerts", label: "Alerts", blurb: "Get alerts on this phone" },
];

const KEY = "hearthguard.lastMode";

function defaultStorage(): Storage | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

export function getLastMode(storage: Storage | undefined = defaultStorage()): Mode | null {
  try {
    const v = storage?.getItem(KEY);
    return MODES.some((m) => m.mode === v) ? (v as Mode) : null;
  } catch {
    return null;
  }
}

export function setLastMode(mode: Mode, storage: Storage | undefined = defaultStorage()): void {
  try {
    storage?.setItem(KEY, mode);
  } catch {
    // Storage blocked (private mode, site data off): remembering is a convenience only.
  }
}
