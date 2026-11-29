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

/** The role a screen belongs to: `/hub`, `/node`, `/alerts` and alert details; other screens have none. */
export function modeForPath(pathname: string): Mode | null {
  const first = "/" + (pathname.split("/")[1] ?? "").toLowerCase(); // routes ignore case
  return MODES.find((m) => m.path === first)?.mode ?? null;
}

/**
 * The role a device takes on by opening this screen: only the role screens themselves. An alert's detail
 * page (a push link, which can open on the hub laptop too) never changes what the device is (P89).
 */
export function roleScreenMode(pathname: string): Mode | null {
  const path = pathname.replace(/\/+$/, "").toLowerCase();
  return MODES.find((m) => m.path === path)?.mode ?? null;
}

/** Where the logo goes (P89): this screen's role, else the device's saved role, else the picker. */
export function homePath(pathname: string, storage: Storage | undefined = defaultStorage()): string {
  const mode = modeForPath(pathname) ?? getLastMode(storage);
  return MODES.find((m) => m.mode === mode)?.path ?? "/";
}

export function setLastMode(mode: Mode, storage: Storage | undefined = defaultStorage()): void {
  try {
    storage?.setItem(KEY, mode);
  } catch {
    // Storage blocked (private mode, site data off): remembering is a convenience only.
  }
}
