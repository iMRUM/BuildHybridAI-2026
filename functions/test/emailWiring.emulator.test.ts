import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { initializeApp, getApps } from "firebase-admin/app";
import { getFirestore, Timestamp, type Firestore } from "firebase-admin/firestore";
import type { BatchResponse, MulticastMessage } from "firebase-admin/messaging";
import type { GetUserFn, MailMessage } from "../src/email.js";
import { handleEventWritten } from "../src/onEvent.js";
import { runSweep } from "../src/escalate.js";

const PROJECT = "hearthguard-2026";
let db: Firestore;

const getUser: GetUserFn = async (uid) => ({ email: `${uid}@example.com`, emailVerified: true });

function fakeMail(fail = false) {
  const sent: MailMessage[] = [];
  const mail = async (m: MailMessage) => {
    if (fail) throw new Error("smtp down");
    sent.push(m);
  };
  return { mail, sent };
}

function fakeSend(fail = false) {
  const calls: MulticastMessage[] = [];
  const send = async (m: MulticastMessage): Promise<BatchResponse> => {
    calls.push(m);
    if (fail) throw new Error("fcm down");
    const responses = m.tokens.map((t) => ({ success: true, messageId: `msg-${t}` }));
    return { responses, successCount: responses.length, failureCount: 0 };
  };
  return { send, calls };
}

async function clear() {
  const host = process.env.FIRESTORE_EMULATOR_HOST;
  if (!host) throw new Error("FIRESTORE_EMULATOR_HOST is not set; run through emulators:exec");
  const res = await fetch(
    `http://${host}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`,
    { method: "DELETE" },
  );
  if (!res.ok) throw new Error(`clear failed: ${res.status}`);
}

const h = () => db.doc("households/h1");
const ev = () => h().collection("events").doc("e1");
const claim = async (id: string) => (await h().collection("pushClaims").doc(id).get()).get("state");
const after = async () => (await ev().get()).data() as never;

async function seed(createdAt = Timestamp.now()) {
  await h().set({ members: { p1: "primary", s1: "secondary" } });
  await h().collection("members").doc("p1").set({ displayName: "P", emailAlerts: true });
  await h().collection("members").doc("s1").set({ displayName: "S", emailAlerts: true });
  await h().collection("members/p1/devices").doc("d1").set({ token: "t1" });
  await h().collection("members/s1/devices").doc("d2").set({ token: "t2" });
  await ev().set({
    ruleName: "Unattended fire",
    room: "Kitchen",
    alertText: "Smoke near the stove",
    status: "confirmed",
    actions: [{ type: "push" }, { type: "escalate" }],
    notifiedAt: null,
    escalatedAt: null,
    ack: null,
    createdAt,
  });
}

beforeAll(() => {
  if (!getApps().length) initializeApp({ projectId: PROJECT });
  db = getFirestore();
});

beforeEach(async () => {
  await clear();
});

describe("handleEventWritten with email", () => {
  beforeEach(() => seed());

  it("emails the opted-in primary alongside the push", async () => {
    const { send, calls } = fakeSend();
    const { mail, sent } = fakeMail();
    await handleEventWritten(db, send, "h1", "e1", await after(), { mail, getUser });
    expect(calls).toHaveLength(1);
    expect(sent.map((m) => m.to)).toEqual(["p1@example.com"]);
  });

  it("sends no email without the email deps (existing callers)", async () => {
    const { send } = fakeSend();
    await handleEventWritten(db, send, "h1", "e1", await after());
    expect(await claim("e1__email")).toBeUndefined();
  });

  it("sends no first email on a later write to an already-notified event", async () => {
    await ev().update({ notifiedAt: Timestamp.now(), ack: { by: "p1" } });
    const { send } = fakeSend();
    const { mail, sent } = fakeMail();
    await handleEventWritten(db, send, "h1", "e1", await after(), { mail, getUser });
    expect(sent).toHaveLength(0);
  });

  it("emails the backup at once on a needs-help check-in", async () => {
    await ev().update({ checkin: { outcome: "needs-help" } });
    const { send } = fakeSend();
    const { mail, sent } = fakeMail();
    await handleEventWritten(db, send, "h1", "e1", await after(), { mail, getUser });
    expect(sent.map((m) => m.to).sort()).toEqual(["p1@example.com", "s1@example.com"]);
    expect(await claim("e1__escalation__email")).toBe("sent");
  });

  it("a failed email makes the trigger retry but the push is already settled", async () => {
    const { send, calls } = fakeSend();
    const { mail } = fakeMail(true);
    await expect(handleEventWritten(db, send, "h1", "e1", await after(), { mail, getUser })).rejects.toThrow();
    expect(calls).toHaveLength(1);
    expect(await claim("e1")).toBe("sent");
  });

  it("keeps the trigger retrying while another invocation holds a live email lease", async () => {
    await h().collection("pushClaims").doc("e1__email").set({
      state: "sending",
      leaseUntil: Timestamp.fromMillis(Date.now() + 60_000),
    });
    const { send } = fakeSend();
    const { mail, sent } = fakeMail();
    await expect(handleEventWritten(db, send, "h1", "e1", await after(), { mail, getUser })).rejects.toThrow(/retrying/);
    expect(sent).toHaveLength(0);
    expect(await claim("e1")).toBe("sent");
  });

  it("a failed push does not stop the email", async () => {
    const { send } = fakeSend(true);
    const { mail, sent } = fakeMail();
    await expect(handleEventWritten(db, send, "h1", "e1", await after(), { mail, getUser })).rejects.toThrow();
    expect(sent).toHaveLength(1);
    expect(await claim("e1__email")).toBe("sent");
  });
});

describe("runSweep with email", () => {
  const T0 = 10_000_000_000;
  const clock = { now: () => T0, sleep: async () => {} };
  beforeEach(() => seed(Timestamp.fromMillis(T0 - 120_000)));

  it("emails the opted-in backup with the escalation push", async () => {
    const { send } = fakeSend();
    const { mail, sent } = fakeMail();
    const r = await runSweep(db, send, { ...clock, email: { mail, getUser } });
    expect(r).toMatchObject({ sent: 1, emailFailed: 0 });
    expect(sent.map((m) => m.to)).toEqual(["s1@example.com"]);
    expect(sent[0].subject).toBe("Backup alert: Unattended fire — Kitchen");
  });

  it("a slow email never delays the next event's escalation push", async () => {
    // Both events are due inside this sweep's lookahead, so they go through the wait loop in order.
    await ev().delete();
    const later = async (id: string, ageMs: number) =>
      h().collection("events").doc(id).set({
        ruleName: "Unattended fire", room: "Kitchen", alertText: "Smoke", status: "confirmed",
        actions: [{ type: "push" }, { type: "escalate" }], notifiedAt: null, escalatedAt: null, ack: null,
        createdAt: Timestamp.fromMillis(T0 - ageMs),
      });
    await later("a", 55_000);
    await later("b", 40_000);
    let release!: () => void;
    const stalled = new Promise<void>((r) => (release = r));
    let first = true;
    const mail = async () => {
      if (first) {
        first = false;
        await stalled;
      }
    };
    const { send, calls } = fakeSend();
    let t = T0;
    const run = runSweep(db, send, { now: () => t, sleep: async (ms) => void (t += ms), email: { mail, getUser } });
    for (let i = 0; i < 200 && calls.length < 2; i++) await new Promise((r) => setTimeout(r, 10));
    expect(calls).toHaveLength(2);
    release();
    expect(await run).toMatchObject({ sent: 2, emailFailed: 0 });
  });

  it("counts a failed email without turning the push into a failure", async () => {
    const { send } = fakeSend();
    const { mail } = fakeMail(true);
    const r = await runSweep(db, send, { ...clock, email: { mail, getUser } });
    expect(r).toMatchObject({ sent: 1, failed: 0, emailFailed: 1 });
  });
});
