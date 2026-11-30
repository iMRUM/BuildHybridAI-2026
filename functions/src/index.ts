import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import { getStorage } from "firebase-admin/storage";
import { onDocumentWritten } from "firebase-functions/v2/firestore";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { onCall, type CallableRequest } from "firebase-functions/v2/https";
import { logger } from "firebase-functions";
import { defineSecret } from "firebase-functions/params";
import { runSweep } from "./escalate.js";
import { iceServersFor } from "./turn.js";
import * as members from "./members.js";
import * as signInCodes from "./signInCodes.js";
import { toHttpsError, type Caller } from "./members.js";
import type { EscalationLike } from "./notify.js";
import { handleEventWritten } from "./onEvent.js";
import { sweepGuestHouseholds } from "./guestSweep.js";
import nodemailer, { type Transporter } from "nodemailer";
import type { GetUserFn, MailFn } from "./email.js";
import * as testEmail from "./testEmail.js";

initializeApp();

/** P111: the Gmail account alert emails come from, and its app password. Values live only in Secret Manager. */
const smtpUser = defineSecret("SMTP_USER");
const smtpPass = defineSecret("SMTP_APP_PASSWORD");

let transport: { user: string; mailer: Transporter } | null = null;

/** The mailer, or null (email off) when either secret is empty. */
function mailer(): MailFn | null {
  const user = smtpUser.value().trim();
  const pass = smtpPass.value().replace(/\s+/g, "");
  if (!user || !pass) return null;
  if (transport?.user !== user) {
    // Short timeouts, well under the 60 s claim lease, so a stalled SMTP connection fails fast instead
    // of holding the trigger or the sweep (nodemailer's defaults run to minutes).
    transport = {
      user,
      mailer: nodemailer.createTransport({
        service: "gmail",
        auth: { user, pass },
        connectionTimeout: 15_000,
        greetingTimeout: 15_000,
        socketTimeout: 20_000,
      }),
    };
  }
  const t = transport.mailer;
  return async (m) => {
    await t.sendMail({ from: `Hearthguard <${user}>`, to: m.to, subject: m.subject, text: m.text, html: m.html });
  };
}

/** A member's Auth address, read at send time and never stored; null for a deleted user. */
const getUser: GetUserFn = async (uid) => {
  try {
    const u = await getAuth().getUser(uid);
    return { email: u.email, emailVerified: u.emailVerified };
  } catch (e) {
    if ((e as { code?: unknown } | null)?.code === "auth/user-not-found") return null;
    throw e;
  }
};

export const onEventWritten = onDocumentWritten(
  {
    document: "households/{hid}/events/{eventId}",
    region: "us-central1",
    retry: true,
    secrets: [smtpUser, smtpPass],
  },
  async (event) => {
    const after = event.data?.after.data() as EscalationLike | undefined;
    const { hid, eventId } = event.params;
    await handleEventWritten(getFirestore(), (m) => getMessaging().sendEachForMulticast(m), hid, eventId, after, {
      mail: mailer(),
      getUser,
    });
  },
);

export const escalateSweep = onSchedule(
  { schedule: "every 1 minutes", region: "us-central1", timeoutSeconds: 120, secrets: [smtpUser, smtpPass] },
  async () => {
    const counts = await runSweep(getFirestore(), (m) => getMessaging().sendEachForMulticast(m), {
      email: { mail: mailer(), getUser },
    });
    logger.info("escalate-sweep", counts);
  },
);

/** P14: guest (demo) households last 24 h; the first run also clears the older ones. */
export const sweepGuests = onSchedule(
  { schedule: "every 24 hours", region: "us-central1", timeoutSeconds: 540 },
  async () => {
    const counts = await sweepGuestHouseholds(getFirestore(), {
      now: () => Date.now(),
      deleteUser: (uid) => getAuth().deleteUser(uid),
      deleteFiles: (prefix) => getStorage().bucket().deleteFiles({ prefix }),
    });
    logger.info("guest-sweep", counts);
  },
);

/** `req.auth` as a Caller; anonymous means the Firebase anonymous sign-in provider. */
function callerOf(req: CallableRequest): Caller | null {
  if (!req.auth) return null;
  return {
    uid: req.auth.uid,
    anonymous: req.auth.token.firebase?.sign_in_provider === "anonymous",
  };
}

type Core<R> = (db: Firestore, caller: Caller | null, data: unknown) => Promise<R>;

/** A thin onCall wrapper: maps auth to a Caller and a MemberError to an HttpsError. */
function memberCallable<R>(core: Core<R>) {
  return onCall({ region: "us-central1" }, async (req) => {
    try {
      return await core(getFirestore(), callerOf(req), req.data);
    } catch (e) {
      throw toHttpsError(e);
    }
  });
}

export const createInvite = memberCallable(members.createInvite);
export const previewInvite = memberCallable(members.previewInvite);
export const revokeInvite = memberCallable(members.revokeInvite);
export const acceptInvite = memberCallable(members.acceptInvite);
export const setMemberRole = memberCallable(members.setMemberRole);
export const removeMember = memberCallable(members.removeMember);

/** P54: the hub mints a one-time sign-in code for its pairing QR. */
export const createSignInCode = onCall({ region: "us-central1", enforceAppCheck: true }, async (req) => {
  try {
    return await signInCodes.createSignInCode(getFirestore(), callerOf(req));
  } catch (e) {
    throw signInCodes.toSignInHttpsError(e);
  }
});

/** P54: a phone swaps a sign-in code for a custom token, with no Google page involved. */
export const redeemSignInCode = onCall({ region: "us-central1", enforceAppCheck: true }, async (req) => {
  try {
    return await signInCodes.redeemSignInCode(getFirestore(), req.data, (uid) => getAuth().createCustomToken(uid));
  } catch (e) {
    throw signInCodes.toSignInHttpsError(e);
  }
});

/** P118: a member sends themselves one test email (1 per minute, 5 per day). */
export const sendTestEmail = onCall(
  { region: "us-central1", enforceAppCheck: true, secrets: [smtpUser, smtpPass] },
  async (req) => {
    try {
      return await testEmail.sendTestEmail(getFirestore(), mailer(), getUser, callerOf(req), req.data);
    } catch (e) {
      throw testEmail.toTestEmailHttpsError(e);
    }
  },
);

const TURN_SECRET = defineSecret("turn-shared-secret");
/** The relay's public IP, written by tools/turn/deploy.sh (kept beside the secret, out of the repo). */
const TURN_HOST = defineSecret("turn-host");

/** A secret's value, or "" when it is not set (emulator without .secret.local): STUN only. */
const valueOr = (s: { value(): string }) => {
  try {
    return s.value().trim();
  } catch {
    return "";
  }
};

/** TURN credentials for the phone and the hub (P27): one username per user per UTC day. */
export const getIceServers = onCall(
  { region: "us-central1", enforceAppCheck: true, secrets: [TURN_SECRET, TURN_HOST] },
  (req) =>
    iceServersFor(callerOf(req), { secret: valueOr(TURN_SECRET), host: valueOr(TURN_HOST) }, Math.floor(Date.now() / 1000)),
);
