// Where the phone and the hub get their ICE servers (P27): a dev override (VITE_ICE_SERVERS), else
// the getIceServers callable (STUN + short-lived TURN credentials for the coturn relay), cached until
// shortly before they expire, else public STUN. A slow or failing callable never blocks a peer for
// more than the timeout.
import { DEFAULT_ICE_SERVERS, parseIceServers } from "./signaling";

export type IceServersFn = () => Promise<RTCIceServer[]>;
export type IceFetch = () => Promise<{ iceServers: RTCIceServer[]; expiresAt: number }>;

// Long enough for a cold start of the function (~5 s observed on 2026-11-19).
const TIMEOUT_MS = 10_000;
const MARGIN_MS = 5 * 60_000;

export function makeIceServers(o: {
  override?: string;
  fetch?: IceFetch;
  now?: () => number;
  timeoutMs?: number;
  marginMs?: number;
}): IceServersFn {
  const { fetch, now = () => Date.now(), timeoutMs = TIMEOUT_MS, marginMs = MARGIN_MS } = o;
  const parsed = parseIceServers(o.override);
  // parseIceServers returns the DEFAULT_ICE_SERVERS object itself when unset or invalid.
  if (parsed !== DEFAULT_ICE_SERVERS || !fetch) return async () => parsed;

  let cached: { iceServers: RTCIceServer[]; expiresAt: number } | null = null;
  let inflight: Promise<RTCIceServer[]> | null = null;
  let warned = false;

  const load = async (): Promise<RTCIceServer[]> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`getIceServers timed out after ${timeoutMs} ms`)), timeoutMs);
    });
    try {
      const r = await Promise.race([fetch(), timeout]);
      cached = r;
      return r.iceServers;
    } catch (err) {
      if (!warned) console.debug("webrtc: no relay credentials, using public STUN", err);
      warned = true;
      return DEFAULT_ICE_SERVERS;
    } finally {
      clearTimeout(timer);
    }
  };

  return () => {
    if (cached && now() < cached.expiresAt - marginMs) return Promise.resolve(cached.iceServers);
    inflight ??= load().finally(() => (inflight = null));
    return inflight;
  };
}

/** Override or public STUN only; the default for code that is not wired to the callable (tests). */
export const defaultIceServers: IceServersFn = makeIceServers({ override: import.meta.env.VITE_ICE_SERVERS });
