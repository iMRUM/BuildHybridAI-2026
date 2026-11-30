/**
 * P118: a member sends themselves one test email, to check that alert emails reach their inbox
 * (or spam folder) before a real alert does.
 *
 * It goes only to the caller's own verified Auth address, read at send time and never stored or
 * logged (as P111). The email opt-in is not a gate: a member can test before turning it on, and the
 * email says which state they are in. Each member may send 1 per minute and 5 per rolling 24 h,
 * counted in the Admin-only doc `households/{hid}/emailTests/{uid}`.
 */
import { Timestamp, type Firestore } from "firebase-admin/firestore";
import { logger } from "firebase-functions";
import { HttpsError, type FunctionsErrorCode } from "firebase-functions/v2/https";
import { escapeHtml, type GetUserFn, type MailFn, type MailMessage } from "./email.js";
import type { Caller } from "./members.js";

export const TEST_COOLDOWN_MS = 60_000;
export const TEST_DAILY_MAX = 5;
export const TEST_WINDOW_MS = 86_400_000;
const PEOPLE_URL = "https://hearthguard-2026.web.app/household";

export type TestEmailReason =
  | "unauthenticated"
  | "guest"
  | "not-member"
  | "bad-request"
  | "no-verified-email"
  | "email-off"
  | "too-soon"
  | "daily-limit"
  | "send-failed";

export class TestEmailError extends Error {
  constructor(
    readonly reason: TestEmailReason,
    readonly retryAfterSec?: number,
  ) {
    super(reason);
  }
}

export type SlotResult =
  | { ok: true; sent: number[] }
  | { ok: false; reason: "too-soon"; retryAfterSec: number }
  | { ok: false; reason: "daily-limit" };

/** The rolling limit: a minute after the last attempt, and at most 5 sends in the last 24 h. */
export function takeSlot(sent: number[], lastAttempt: number | null, now: number): SlotResult {
  if (lastAttempt !== null && now - lastAttempt < TEST_COOLDOWN_MS) {
    return { ok: false, reason: "too-soon", retryAfterSec: Math.ceil((lastAttempt + TEST_COOLDOWN_MS - now) / 1000) };
  }
  const kept = sent.filter((t) => t > now - TEST_WINDOW_MS);
  if (kept.length >= TEST_DAILY_MAX) return { ok: false, reason: "daily-limit" };
  return { ok: true, sent: [...kept, now] };
}

export function buildTestEmail(to: string, opts: { alertsOn: boolean; role: "primary" | "secondary" }): MailMessage {
  const when = opts.role === "primary" ? "when the hub confirms an alert" : "when nobody answers a critical alert in time";
  const paras = [
    "This is a test from Hearthguard. If you can read this, alert emails reach you.",
    opts.alertsOn
      ? `Email alerts are on: you'll get one ${when}.`
      : 'Email alerts are off. Turn on "Email me alerts" in People to get them.',
    "If this landed in spam, mark it Not spam so real alerts reach your inbox.",
  ];
  return {
    to,
    subject: "Hearthguard test email",
    text: `${paras.join("\n\n")}\n\nOpen People: ${PEOPLE_URL}`,
    html:
      paras.map((p) => `<p style="font-size:16px">${escapeHtml(p)}</p>`).join("") +
      `<p><a href="${PEOPLE_URL}">Open People</a></p>`,
  };
}

type TestDoc = { sent?: Timestamp[]; lastAttempt?: Timestamp };

/** Sends the caller one test email, or throws a TestEmailError saying why not. */
export async function sendTestEmail(
  db: Firestore,
  mail: MailFn | null,
  getUser: GetUserFn,
  caller: Caller | null,
  data: unknown,
  now = Date.now(),
): Promise<{ ok: true }> {
  if (!caller) throw new TestEmailError("unauthenticated");
  if (caller.anonymous) throw new TestEmailError("guest");
  const hid = (data as { hid?: unknown } | null)?.hid;
  if (typeof hid !== "string" || hid.length === 0 || hid.length > 128 || hid.includes("/")) {
    throw new TestEmailError("bad-request");
  }
  const household = db.doc(`households/${hid}`);
  const hh = await household.get();
  const members = hh.get("members") as Record<string, string> | undefined;
  const role = hh.exists ? members?.[caller.uid] : undefined;
  if (role !== "primary" && role !== "secondary") throw new TestEmailError("not-member");
  if (hh.get("anonymous") === true) throw new TestEmailError("guest");
  const user = await getUser(caller.uid);
  if (!user?.emailVerified || !user.email) throw new TestEmailError("no-verified-email");
  if (!mail) throw new TestEmailError("email-off");

  const ref = household.collection("emailTests").doc(caller.uid);
  await db.runTransaction(async (tx) => {
    const doc = (await tx.get(ref)).data() as TestDoc | undefined;
    const slot = takeSlot(
      (doc?.sent ?? []).map((t) => t.toMillis()),
      doc?.lastAttempt?.toMillis() ?? null,
      now,
    );
    if (!slot.ok) throw new TestEmailError(slot.reason, slot.reason === "too-soon" ? slot.retryAfterSec : undefined);
    tx.set(ref, { sent: slot.sent.map((t) => Timestamp.fromMillis(t)), lastAttempt: Timestamp.fromMillis(now) });
  });

  const profile = await household.collection("members").doc(caller.uid).get();
  try {
    await mail(buildTestEmail(user.email, { alertsOn: profile.get("emailAlerts") === true, role }));
  } catch (err) {
    // A failed send gives back its daily slot; lastAttempt stays, so the minute's wait still holds.
    await db.runTransaction(async (tx) => {
      const doc = (await tx.get(ref)).data() as TestDoc | undefined;
      const sent = (doc?.sent ?? []).filter((t) => t.toMillis() !== now);
      tx.set(ref, { sent, lastAttempt: doc?.lastAttempt ?? Timestamp.fromMillis(now) });
    });
    const e = err as { code?: unknown; responseCode?: unknown } | null;
    logger.warn("email-test-failed", { hid, uid: caller.uid, code: e?.code ?? null, responseCode: e?.responseCode ?? null });
    throw new TestEmailError("send-failed");
  }
  logger.info("email-test", { hid, uid: caller.uid, result: "sent" });
  return { ok: true };
}

const STATUS: Record<TestEmailReason, FunctionsErrorCode> = {
  unauthenticated: "unauthenticated",
  guest: "permission-denied",
  "not-member": "permission-denied",
  "bad-request": "invalid-argument",
  "no-verified-email": "failed-precondition",
  "email-off": "unavailable",
  "too-soon": "resource-exhausted",
  "daily-limit": "resource-exhausted",
  "send-failed": "internal",
};

export function toTestEmailHttpsError(e: unknown): unknown {
  if (!(e instanceof TestEmailError)) return e;
  return e.retryAfterSec !== undefined
    ? new HttpsError(STATUS[e.reason], e.reason, { retryAfterSec: e.retryAfterSec })
    : new HttpsError(STATUS[e.reason], e.reason);
}
