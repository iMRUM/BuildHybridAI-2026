// Short-lived TURN credentials for the coturn relay (P27), in coturn's TURN REST mode
// (`use-auth-secret`): username "<expiry>:<uid>", credential base64(HMAC-SHA1(secret, username)).
import { createHmac } from "node:crypto";
import { HttpsError } from "firebase-functions/v2/https";
import type { Caller } from "./members.js";

export type RTCIceServerLike = { urls: string | string[]; username?: string; credential?: string };
export type IceServersResult = { iceServers: RTCIceServerLike[]; expiresAt: number };

const STUN: RTCIceServerLike = { urls: "stun:stun.l.google.com:19302" };
const DAY_SEC = 86_400;

/** Expiry at the end of tomorrow (UTC): one username per user per day, valid for 24 to 48 h.
 * coturn counts user-quota per username, so a stable username makes it a per-user limit. */
export function dailyExpirySec(nowSec: number): number {
  return (Math.floor(nowSec / DAY_SEC) + 2) * DAY_SEC;
}
/** How long a STUN-only answer may be cached by the client. */
const STUN_ONLY_TTL_SEC = 3_600;

export function turnCredentials(
  secret: string,
  uid: string,
  nowSec: number,
  ttlSec: number,
): { username: string; credential: string; expiresAt: number } {
  const expiry = nowSec + ttlSec;
  const username = `${expiry}:${uid}`;
  const credential = createHmac("sha1", secret).update(username).digest("base64");
  return { username, credential, expiresAt: expiry * 1000 };
}

export function iceServersFor(caller: Caller | null, cfg: { secret: string; host: string }, nowSec: number): IceServersResult {
  if (!caller) throw new HttpsError("unauthenticated", "Sign in first.");
  if (caller.anonymous) throw new HttpsError("permission-denied", "Guest accounts cannot pair a phone.");
  if (!cfg.secret || !cfg.host) return { iceServers: [STUN], expiresAt: (nowSec + STUN_ONLY_TTL_SEC) * 1000 };
  const { username, credential, expiresAt } = turnCredentials(cfg.secret, caller.uid, nowSec, dailyExpirySec(nowSec) - nowSec);
  const turn: RTCIceServerLike = {
    urls: [`turn:${cfg.host}:3478?transport=udp`, `turn:${cfg.host}:3478?transport=tcp`],
    username,
    credential,
  };
  return { iceServers: [STUN, turn], expiresAt };
}
