export type Pairing = { hid: string; sourceId: string };

const KEY = "hearthguard.nodePairing";

/**
 * The origin the phone's join link points at: VITE_JOIN_ORIGIN (e.g. http://<laptop-ip>:<port>
 * for LAN testing) when set, else this page's origin. The hub itself stays on localhost, a secure
 * context, so its audio checks, ping and hub lock keep working.
 */
export function joinOrigin(): string {
  const env = (import.meta.env.VITE_JOIN_ORIGIN ?? "").trim().replace(/\/+$/, "");
  return env || location.origin;
}

/** The address a phone opens (via QR) to become the camera for `sourceId`. */
export function joinUrl(origin: string, p: Pairing): string {
  const q = new URLSearchParams({ hid: p.hid, source: p.sourceId });
  return `${origin}/node?${q.toString()}`;
}

export function parsePairing(search: string): Pairing | null {
  const q = new URLSearchParams(search);
  const hid = q.get("hid");
  const sourceId = q.get("source");
  return hid && sourceId ? { hid, sourceId } : null;
}

function store(storage?: Storage): Storage | null {
  try {
    return storage ?? localStorage;
  } catch {
    return null;
  }
}

export function loadPairing(storage?: Storage): Pairing | null {
  try {
    const raw = store(storage)?.getItem(KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<Pairing> | null;
    return v && typeof v.hid === "string" && typeof v.sourceId === "string" && v.hid && v.sourceId
      ? { hid: v.hid, sourceId: v.sourceId }
      : null;
  } catch {
    return null;
  }
}

export function savePairing(p: Pairing, storage?: Storage): void {
  try {
    store(storage)?.setItem(KEY, JSON.stringify(p));
  } catch {
    /* storage blocked: the phone just has to be re-paired after a reload */
  }
}

export function clearPairing(storage?: Storage): void {
  try {
    store(storage)?.removeItem(KEY);
  } catch {
    /* nothing to clear */
  }
}
