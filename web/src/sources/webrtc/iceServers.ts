// Where the phone and the hub get their ICE servers (P27): a dev override (VITE_ICE_SERVERS), else
// the getIceServers callable (STUN + short-lived TURN credentials for the coturn relay), else public
// STUN. Credentials are cached until they expire; within the margin before expiry the cached ones are
// still returned at once while one refresh runs in the background (P30), so a refresh never delays an
// ICE restart. After a failed or timed-out fetch, the callable is not tried again for a while (P30):
// the still-valid cache, else public STUN, is returned at once. Never rejects.
import { DEFAULT_ICE_SERVERS, parseIceServers } from "./signaling";

export type IceServersFn = () => Promise<RTCIceServer[]>;
export type IceFetch = () => Promise<{ iceServers: RTCIceServer[]; expiresAt: number }>;

// Long enough for a cold start of the function (~5 s observed on 2026-11-19).
const TIMEOUT_MS = 10_000;
const MARGIN_MS = 5 * 60_000;
const FAIL_RETRY_MS = 60_000;

export function makeIceServers(o: {
  override?: string;
  fetch?: IceFetch;
  now?: () => number;
  timeoutMs?: number;
  marginMs?: number;
  /** After a failed fetch, how long to serve the fallback without calling again. */
  failRetryMs?: number;
}): IceServersFn {
  const { fetch, now = () => Date.now(), timeoutMs = TIMEOUT_MS, marginMs = MARGIN_MS, failRetryMs = FAIL_RETRY_MS } = o;
  const parsed = parseIceServers(o.override);
  // parseIceServers returns the DEFAULT_ICE_SERVERS object itself when unset or invalid.
  if (parsed !== DEFAULT_ICE_SERVERS || !fetch) return async () => parsed;

  let cached: { iceServers: RTCIceServer[]; expiresAt: number } | null = null;
  let inflight: Promise<RTCIceServer[]> | null = null;
  let failedAt: number | null = null;

  const valid = (): RTCIceServer[] | null => (cached && now() < cached.expiresAt ? cached.iceServers : null);

  const load = async (): Promise<RTCIceServer[]> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`getIceServers timed out after ${timeoutMs} ms`)), timeoutMs);
    });
    try {
      const r = await Promise.race([fetch(), timeout]);
      cached = r;
      failedAt = null;
      return r.iceServers;
    } catch (err) {
      failedAt = now();
      console.warn("webrtc: no relay credentials; using cached or public STUN, retrying in 60 s", err);
      return valid() ?? DEFAULT_ICE_SERVERS;
    } finally {
      clearTimeout(timer);
    }
  };

  const refresh = (): Promise<RTCIceServer[]> => (inflight ??= load().finally(() => (inflight = null)));

  return () => {
    const t = now();
    if (cached && t < cached.expiresAt - marginMs) return Promise.resolve(cached.iceServers);
    if (failedAt !== null && t - failedAt < failRetryMs) return Promise.resolve(valid() ?? DEFAULT_ICE_SERVERS);
    const stale = valid();
    if (stale) {
      void refresh();
      return Promise.resolve(stale);
    }
    return refresh();
  };
}

/** Override or public STUN only; the default for code that is not wired to the callable (tests). */
export const defaultIceServers: IceServersFn = makeIceServers({ override: import.meta.env.VITE_ICE_SERVERS });
