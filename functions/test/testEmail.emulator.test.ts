import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { logger } from "firebase-functions";
import { initializeApp, getApps } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import type { GetUserFn, MailMessage } from "../src/email.js";
import { sendTestEmail, TestEmailError } from "../src/testEmail.js";

const PROJECT = "hearthguard-2026";
const T = 1_800_000_000_000;
let db: Firestore;

const USERS: Record<string, { email?: string; emailVerified: boolean }> = {
  p1: { email: "p1@example.com", emailVerified: true },
  s1: { email: "s1@example.com", emailVerified: true },
  un: { email: "un@example.com", emailVerified: false },
  out: { email: "out@example.com", emailVerified: true },
};
const getUser: GetUserFn = async (uid) => USERS[uid] ?? null;
const me = (uid: string) => ({ uid, anonymous: false });

function fakeMail(fail = false) {
  const sent: MailMessage[] = [];
  const mail = async (m: MailMessage) => {
    if (fail) throw Object.assign(new Error("smtp down for p1@example.com"), { code: "EAUTH", responseCode: 535 });
    sent.push(m);
  };
  return { mail, sent };
}

async function clear() {
  const host = process.env.FIRESTORE_EMULATOR_HOST;
  if (!host) throw new Error("FIRESTORE_EMULATOR_HOST is not set; run through emulators:exec");
  const res = await fetch(`http://${host}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, {
    method: "DELETE",
  });
  if (!res.ok) throw new Error(`clear failed: ${res.status}`);
}

const h = () => db.doc("households/h1");

async function reason(p: Promise<unknown>): Promise<string> {
  try {
    await p;
    return "resolved";
  } catch (e) {
    if (e instanceof TestEmailError) return e.reason;
    throw e;
  }
}

beforeAll(() => {
  if (!getApps().length) initializeApp({ projectId: PROJECT });
  db = getFirestore();
});

let info: ReturnType<typeof vi.spyOn>;
let warn: ReturnType<typeof vi.spyOn>;

beforeEach(async () => {
  await clear();
  await h().set({ members: { p1: "primary", s1: "secondary", un: "primary" } });
  await h().collection("members").doc("p1").set({ displayName: "P1", emailAlerts: true });
  await h().collection("members").doc("s1").set({ displayName: "S1" });
  info = vi.spyOn(logger, "info").mockImplementation(() => {});
  warn = vi.spyOn(logger, "warn").mockImplementation(() => {});
});

afterEach(() => {
  // The address never reaches a log line.
  for (const call of [...info.mock.calls, ...warn.mock.calls]) expect(JSON.stringify(call)).not.toContain("@");
  vi.restoreAllMocks();
});

describe("sendTestEmail", () => {
  it("sends one email to the caller's own address", async () => {
    const m = fakeMail();
    await sendTestEmail(db, m.mail, getUser, me("p1"), { hid: "h1" }, T);
    expect(m.sent).toHaveLength(1);
    expect(m.sent[0].to).toBe("p1@example.com");
    expect(m.sent[0].text).toContain("Email alerts are on");
  });

  it("sends while the switch is off, saying alerts are off", async () => {
    const m = fakeMail();
    await sendTestEmail(db, m.mail, getUser, me("s1"), { hid: "h1" }, T);
    expect(m.sent[0].to).toBe("s1@example.com");
    expect(m.sent[0].text).toContain("Email alerts are off");
  });

  it("refuses a second email within a minute", async () => {
    const m = fakeMail();
    await sendTestEmail(db, m.mail, getUser, me("p1"), { hid: "h1" }, T);
    const err = await sendTestEmail(db, m.mail, getUser, me("p1"), { hid: "h1" }, T + 10_000).catch((e) => e);
    expect(err).toBeInstanceOf(TestEmailError);
    expect(err.reason).toBe("too-soon");
    expect(err.retryAfterSec).toBe(50);
    expect(m.sent).toHaveLength(1);
  });

  it("refuses a sixth email within 24 hours", async () => {
    const m = fakeMail();
    for (let i = 0; i < 5; i++) await sendTestEmail(db, m.mail, getUser, me("p1"), { hid: "h1" }, T + i * 61_000);
    expect(await reason(sendTestEmail(db, m.mail, getUser, me("p1"), { hid: "h1" }, T + 5 * 61_000))).toBe("daily-limit");
    expect(m.sent).toHaveLength(5);
  });

  it("limits each member separately", async () => {
    const m = fakeMail();
    await sendTestEmail(db, m.mail, getUser, me("p1"), { hid: "h1" }, T);
    await sendTestEmail(db, m.mail, getUser, me("s1"), { hid: "h1" }, T + 1000);
    expect(m.sent).toHaveLength(2);
  });

  it("gives only one of two simultaneous taps a slot", async () => {
    const m = fakeMail();
    const results = await Promise.all([
      reason(sendTestEmail(db, m.mail, getUser, me("p1"), { hid: "h1" }, T)),
      reason(sendTestEmail(db, m.mail, getUser, me("p1"), { hid: "h1" }, T)),
    ]);
    expect(results.sort()).toEqual(["resolved", "too-soon"]);
    expect(m.sent).toHaveLength(1);
  });

  it("refuses a guest household", async () => {
    await h().set({ anonymous: true }, { merge: true });
    const m = fakeMail();
    expect(await reason(sendTestEmail(db, m.mail, getUser, me("p1"), { hid: "h1" }, T))).toBe("guest");
    expect(m.sent).toHaveLength(0);
  });

  it("refuses an anonymous caller", async () => {
    const m = fakeMail();
    expect(await reason(sendTestEmail(db, m.mail, getUser, { uid: "p1", anonymous: true }, { hid: "h1" }, T))).toBe("guest");
  });

  it("refuses someone who is not a member", async () => {
    const m = fakeMail();
    expect(await reason(sendTestEmail(db, m.mail, getUser, me("out"), { hid: "h1" }, T))).toBe("not-member");
    expect(await reason(sendTestEmail(db, m.mail, getUser, me("p1"), { hid: "nope" }, T))).toBe("not-member");
    expect(m.sent).toHaveLength(0);
  });

  it("refuses a bad request and a signed-out caller", async () => {
    const m = fakeMail();
    expect(await reason(sendTestEmail(db, m.mail, getUser, me("p1"), {}, T))).toBe("bad-request");
    expect(await reason(sendTestEmail(db, m.mail, getUser, me("p1"), { hid: "h1/x" }, T))).toBe("bad-request");
    expect(await reason(sendTestEmail(db, m.mail, getUser, null, { hid: "h1" }, T))).toBe("unauthenticated");
  });

  it("refuses an unverified address", async () => {
    const m = fakeMail();
    expect(await reason(sendTestEmail(db, m.mail, getUser, me("un"), { hid: "h1" }, T))).toBe("no-verified-email");
    expect(m.sent).toHaveLength(0);
  });

  it("says email is off without a mailer, and uses no slot", async () => {
    expect(await reason(sendTestEmail(db, null, getUser, me("p1"), { hid: "h1" }, T))).toBe("email-off");
    expect((await h().collection("emailTests").doc("p1").get()).exists).toBe(false);
  });

  it("gives back the daily slot after a failed send but keeps the minute's wait", async () => {
    expect(await reason(sendTestEmail(db, fakeMail(true).mail, getUser, me("p1"), { hid: "h1" }, T))).toBe("send-failed");
    expect((await h().collection("emailTests").doc("p1").get()).get("sent")).toEqual([]);
    expect(warn).toHaveBeenCalledWith("email-test-failed", expect.objectContaining({ code: "EAUTH", responseCode: 535 }));
    const m = fakeMail();
    expect(await reason(sendTestEmail(db, m.mail, getUser, me("p1"), { hid: "h1" }, T + 30_000))).toBe("too-soon");
    expect(await reason(sendTestEmail(db, m.mail, getUser, me("p1"), { hid: "h1" }, T + 61_000))).toBe("resolved");
    expect(m.sent).toHaveLength(1);
  });
});
