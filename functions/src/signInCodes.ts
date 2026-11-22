/**
 * One-time sign-in codes (P54). The hub mints a code shown in its pairing QR; a phone whose
 * Chrome can't reach Google's sign-in page redeems it for a custom token of the hub's user.
 * Only the code's SHA-256 is stored; a code works once and for 10 minutes.
 */
import { createHash, randomBytes } from "node:crypto";
import { Timestamp, type Firestore } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import type { Caller } from "./members.js";

export type SignInCodeErrorCode =
  | "unauthenticated"
  | "anonymous"
  | "bad-request"
  | "code-invalid"
  | "code-used"
  | "code-expired";

export class SignInCodeError extends Error {
  readonly code: SignInCodeErrorCode;
  constructor(code: SignInCodeErrorCode) {
    super(code);
    this.name = "SignInCodeError";
    this.code = code;
  }
}

export const SIGN_IN_CODE_TTL_MS = 10 * 60 * 1000;
/** Room for several pairing QRs open at once, each renewing every 2 minutes within the 10-minute TTL. */
export const MAX_OPEN_CODES = 20;
const COLLECTION = "signInCodes";
const CODE_RE = /^[A-Za-z0-9_-]{16,128}$/;

/** Maps a SignInCodeError to the HttpsError a client sees; anything else passes through. */
export function toSignInHttpsError(e: unknown): unknown {
  if (!(e instanceof SignInCodeError)) return e;
  const status =
    e.code === "unauthenticated"
      ? "unauthenticated"
      : e.code === "anonymous"
        ? "permission-denied"
        : e.code === "bad-request"
          ? "invalid-argument"
          : "failed-precondition";
  return new HttpsError(status, e.code);
}

/** The stored id of a code: its hex SHA-256. */
export function hashCode(code: string): string {
  return createHash("sha256").update(code).digest("hex");
}

/** Mints a code for a signed-in (non-guest) caller. Keeps at most MAX_OPEN_CODES open per user. */
export async function createSignInCode(
  db: Firestore,
  caller: Caller | null,
  now: number = Date.now(),
): Promise<{ code: string; expiresAt: number }> {
  if (!caller) throw new SignInCodeError("unauthenticated");
  if (caller.anonymous) throw new SignInCodeError("anonymous");

  const col = db.collection(COLLECTION);
  const mine = await col.where("uid", "==", caller.uid).get();
  const batch = db.batch();
  const open = mine.docs
    .filter((d) => {
      const expired = (d.get("expiresAt") as Timestamp).toMillis() <= now || d.get("used") === true;
      if (expired) batch.delete(d.ref);
      return !expired;
    })
    .sort((a, b) => (a.get("createdAt") as Timestamp).toMillis() - (b.get("createdAt") as Timestamp).toMillis());
  for (const d of open.slice(0, Math.max(0, open.length - (MAX_OPEN_CODES - 1)))) batch.delete(d.ref);

  const code = randomBytes(32).toString("base64url");
  const expiresAt = now + SIGN_IN_CODE_TTL_MS;
  batch.set(col.doc(hashCode(code)), {
    uid: caller.uid,
    createdAt: Timestamp.fromMillis(now),
    expiresAt: Timestamp.fromMillis(expiresAt),
    used: false,
  });
  await batch.commit();
  return { code, expiresAt };
}

/** Consumes a code (once) and returns a custom token for its user. */
export async function redeemSignInCode(
  db: Firestore,
  data: unknown,
  mintToken: (uid: string) => Promise<string>,
  now: number = Date.now(),
): Promise<{ token: string }> {
  const code = (data as { code?: unknown } | null | undefined)?.code;
  if (typeof code !== "string" || !CODE_RE.test(code)) throw new SignInCodeError("bad-request");

  const ref = db.collection(COLLECTION).doc(hashCode(code));
  // Mint inside the transaction, before marking the code used: a failed mint (IAM, a blip)
  // leaves the code usable. A retried transaction only mints a spare token nobody receives.
  const token = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new SignInCodeError("code-invalid");
    if (snap.get("used") === true) throw new SignInCodeError("code-used");
    if ((snap.get("expiresAt") as Timestamp).toMillis() <= now) throw new SignInCodeError("code-expired");
    const t = await mintToken(snap.get("uid") as string);
    tx.update(ref, { used: true });
    return t;
  });
  return { token };
}
