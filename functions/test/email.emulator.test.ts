import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { logger } from "firebase-functions";
import { initializeApp, getApps } from "firebase-admin/app";
import { getFirestore, Timestamp, type Firestore } from "firebase-admin/firestore";
import { emailEvent, emailRecipients, type GetUserFn, type MailMessage } from "../src/email.js";

const PROJECT = "hearthguard-2026";
let db: Firestore;

const USERS: Record<string, { email?: string; emailVerified: boolean }> = {
  p1: { email: "p1@example.com", emailVerified: true },
  p2: { email: "p2@example.com", emailVerified: true },
  s1: { email: "s1@example.com", emailVerified: true },
  s2: { email: "s2@example.com", emailVerified: true },
  un: { email: "un@example.com", emailVerified: false },
};
const getUser: GetUserFn = async (uid) => USERS[uid] ?? null;

function fakeMail(fail: (to: string) => boolean = () => false) {
  const sent: MailMessage[] = [];
  const mail = async (m: MailMessage) => {
    if (fail(m.to)) throw new Error("smtp down");
    sent.push(m);
  };
  return { mail, sent };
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
const profile = (uid: string, emailAlerts?: boolean) =>
  h().collection("members").doc(uid).set({ displayName: uid, ...(emailAlerts === undefined ? {} : { emailAlerts }) });

async function seed() {
  await h().set({ members: { p1: "primary", p2: "primary", s1: "secondary", s2: "secondary", un: "primary", gone: "primary" } });
  await profile("p1", true);
  await profile("p2");
  await profile("s1", true);
  await profile("s2", false);
  await profile("un", true);
  await profile("gone", true);
  await h().collection("events").doc("e1").set({
    ruleName: "Unattended fire",
    room: "Kitchen",
    alertText: "Smoke near the stove",
    status: "confirmed",
    actions: [{ type: "push" }, { type: "escalate" }],
    notifiedAt: null,
    escalatedAt: null,
    ack: null,
  });
}

beforeAll(() => {
  if (!getApps().length) initializeApp({ projectId: PROJECT });
  db = getFirestore();
});

beforeEach(async () => {
  await clear();
  await seed();
});

describe("emailRecipients", () => {
  it("keeps only opted-in primaries with a verified address", async () => {
    expect(await emailRecipients(db, getUser, "h1", "primary")).toEqual([{ uid: "p1", email: "p1@example.com" }]);
  });
  it("keeps only opted-in secondaries for an escalation", async () => {
    expect(await emailRecipients(db, getUser, "h1", "escalation")).toEqual([{ uid: "s1", email: "s1@example.com" }]);
  });
  it("gives a guest household nobody, even when opted in", async () => {
    await h().set({ anonymous: true }, { merge: true });
    expect(await emailRecipients(db, getUser, "h1", "primary")).toEqual([]);
  });
});

describe("emailEvent", () => {
  it("is disabled without a mailer and writes no claim", async () => {
    expect(await emailEvent(db, null, getUser, "h1", "e1")).toBe("disabled");
    expect((await h().collection("pushClaims").doc("e1__email").get()).exists).toBe(false);
  });

  it("emails each opted-in primary once and records the result on the claim", async () => {
    const { mail, sent } = fakeMail();
    expect(await emailEvent(db, mail, getUser, "h1", "e1")).toBe("sent");
    expect(sent.map((m) => m.to)).toEqual(["p1@example.com"]);
    // P114: the settings screen is People now.
    expect(sent[0].text).toMatch(/email alerts in Hearthguard \(People\)\.$/);
    expect(sent[0].html).toContain("email alerts in Hearthguard (People).");
    const claim = (await h().collection("pushClaims").doc("e1__email").get()).data();
    expect(claim).toEqual({ state: "sent", results: { p1: "sent" } });
    expect(await emailEvent(db, mail, getUser, "h1", "e1")).toBe("already-sent");
    expect(sent).toHaveLength(1);
  });

  it("still sends when the push already stamped notifiedAt", async () => {
    await h().collection("events").doc("e1").update({ notifiedAt: Timestamp.now() });
    const { mail, sent } = fakeMail();
    expect(await emailEvent(db, mail, getUser, "h1", "e1")).toBe("sent");
    expect(sent).toHaveLength(1);
  });

  it("is no-recipients when nobody opted in, and settles the claim", async () => {
    await profile("p1", false);
    const { mail, sent } = fakeMail();
    expect(await emailEvent(db, mail, getUser, "h1", "e1")).toBe("no-recipients");
    expect(sent).toHaveLength(0);
    expect((await h().collection("pushClaims").doc("e1__email").get()).get("state")).toBe("sent");
  });

  it("skips an event that is not eligible", async () => {
    await h().collection("events").doc("e1").update({ status: "pending" });
    const { mail } = fakeMail();
    expect(await emailEvent(db, mail, getUser, "h1", "e1")).toBe("skipped");
  });

  it("releases the lease and throws when every send fails", async () => {
    const { mail } = fakeMail(() => true);
    await expect(emailEvent(db, mail, getUser, "h1", "e1")).rejects.toThrow();
    expect((await h().collection("pushClaims").doc("e1__email").get()).exists).toBe(false);
  });

  it("records a partial failure per recipient", async () => {
    await profile("p2", true);
    const { mail } = fakeMail((to) => to.startsWith("p2"));
    expect(await emailEvent(db, mail, getUser, "h1", "e1")).toBe("sent");
    expect((await h().collection("pushClaims").doc("e1__email").get()).get("results")).toEqual({ p1: "sent", p2: "failed" });
  });

  it("skips an event older than an hour, so a fixed mail setup never sends stale alerts", async () => {
    await h().collection("events").doc("e1").update({ createdAt: Timestamp.fromMillis(Date.now() - 2 * 3_600_000) });
    const { mail, sent } = fakeMail();
    expect(await emailEvent(db, mail, getUser, "h1", "e1")).toBe("skipped");
    expect(sent).toHaveLength(0);
  });

  it("logs each failed send with its code and never the address", async () => {
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => {});
    const mail = async () => {
      throw Object.assign(new Error("Invalid login for p1@example.com"), { code: "EAUTH", responseCode: 535 });
    };
    await expect(emailEvent(db, mail, getUser, "h1", "e1")).rejects.toThrow();
    expect(warn).toHaveBeenCalledWith("email-failed", expect.objectContaining({ uid: "p1", code: "EAUTH", responseCode: 535 }));
    expect(JSON.stringify(warn.mock.calls)).not.toContain("@");
    warn.mockRestore();
  });

  it("uses its own claim for an escalation and the backup wording", async () => {
    const { mail, sent } = fakeMail();
    expect(await emailEvent(db, mail, getUser, "h1", "e1", Date.now(), { kind: "escalation", afterSec: 60 })).toBe("sent");
    expect(sent.map((m) => m.to)).toEqual(["s1@example.com"]);
    expect(sent[0].subject).toBe("Backup alert: Unattended fire — Kitchen");
    expect((await h().collection("pushClaims").doc("e1__escalation__email").get()).get("state")).toBe("sent");
  });
});
