import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { initializeApp, getApps } from "firebase-admin/app";
import { getFirestore, Timestamp, type Firestore } from "firebase-admin/firestore";
import type { BatchResponse, MulticastMessage } from "firebase-admin/messaging";
import { runSweep } from "../src/escalate.js";

const PROJECT = "hearthguard-2026";
const T0 = 10_000_000_000;
let db: Firestore;

/** A fake FCM send; `fail(m)` makes a call throw. */
function fakeSend(fail: (m: MulticastMessage) => boolean = () => false) {
  const calls: MulticastMessage[] = [];
  const send = async (m: MulticastMessage): Promise<BatchResponse> => {
    calls.push(m);
    if (fail(m)) throw new Error("boom");
    const responses = m.tokens.map((t) => ({ success: true, messageId: `msg-${t}` }));
    return { responses, successCount: responses.length, failureCount: 0 };
  };
  return { send, calls };
}

/** A fake clock; sleep advances it, optionally running a hook first. */
function fakeClock(hook: (ms: number) => Promise<void> = async () => {}) {
  let t = T0;
  const sleeps: number[] = [];
  return {
    now: () => t,
    sleep: async (ms: number) => {
      sleeps.push(ms);
      await hook(ms);
      t += ms;
    },
    sleeps,
  };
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

async function seedHousehold(extra: Record<string, unknown> = {}) {
  const h = db.doc("households/h1");
  await h.set({ members: { u1: "primary", u2: "secondary" }, ...extra });
  await h.collection("members/u2/devices").doc("d3").set({ token: "t3" });
}

/** An unacked confirmed event created `ageMs` before T0. */
async function seedEvent(id: string, ageMs: number) {
  await db.doc(`households/h1/events/${id}`).set({
    ruleName: "Unattended fire",
    room: "Kitchen",
    alertText: "Smoke near the stove",
    status: "confirmed",
    actions: [{ type: "push" }, { type: "escalate" }],
    notifiedAt: null,
    ack: null,
    escalatedAt: null,
    createdAt: Timestamp.fromMillis(T0 - ageMs),
  });
}

const escalatedAt = async (id: string) =>
  (await db.doc(`households/h1/events/${id}`).get()).get("escalatedAt");

beforeAll(() => {
  if (!getApps().length) initializeApp({ projectId: PROJECT });
  db = getFirestore();
});

beforeEach(async () => {
  await clear();
});

describe("runSweep", () => {
  it("sends an overdue event once", async () => {
    await seedHousehold();
    await seedEvent("e1", 70_000);
    const { send, calls } = fakeSend();
    const clock = fakeClock();
    const r = await runSweep(db, send, clock);
    expect(r).toEqual({ sent: 1, unreached: 0, skipped: 0, abandoned: 0, failed: 0, emailFailed: 0 });
    expect(calls).toHaveLength(1);
    expect(calls[0].tokens).toEqual(["t3"]);
    expect(await escalatedAt("e1")).toBeInstanceOf(Timestamp);
    expect(await runSweep(db, send, clock)).toMatchObject({ sent: 0 });
    expect(calls).toHaveLength(1);
  });

  it("waits for an event due in 30 s, then sends", async () => {
    await seedHousehold();
    await seedEvent("e1", 30_000);
    const { send, calls } = fakeSend();
    const clock = fakeClock();
    const r = await runSweep(db, send, clock);
    expect(r.sent).toBe(1);
    expect(clock.sleeps).toHaveLength(1);
    expect(clock.sleeps[0]).toBeGreaterThanOrEqual(29_000);
    expect(clock.sleeps[0]).toBeLessThanOrEqual(30_000);
    expect(calls).toHaveLength(1);
  });

  it("lets an ack during the wait win", async () => {
    await seedHousehold();
    await seedEvent("e1", 30_000);
    const { send, calls } = fakeSend();
    const clock = fakeClock(async () => {
      await db.doc("households/h1/events/e1").update({ ack: { by: "u1", at: Timestamp.now() } });
    });
    const r = await runSweep(db, send, clock);
    expect(calls).toHaveLength(0);
    expect(r.sent).toBe(0);
    expect(r.skipped).toBe(1);
    expect(await escalatedAt("e1")).toBeNull();
  });

  it("ignores events older than 1 h", async () => {
    await seedHousehold();
    await seedEvent("e1", 3_600_001);
    const { send, calls } = fakeSend();
    const r = await runSweep(db, send, fakeClock());
    expect(r).toEqual({ sent: 0, unreached: 0, skipped: 0, abandoned: 0, failed: 0, emailFailed: 0 });
    expect(calls).toHaveLength(0);
    expect(await escalatedAt("e1")).toBeNull();
    expect((await db.doc("households/h1/pushClaims/e1__escalation").get()).exists).toBe(false);
  });

  it("honours a custom escalateAfterSec", async () => {
    // 70 s old with a 180 s delay is due in 110 s: beyond this run's lookahead, so untouched.
    await seedHousehold({ settings: { escalateAfterSec: 180 } });
    await seedEvent("e1", 70_000);
    const { send, calls } = fakeSend();
    const r = await runSweep(db, send, fakeClock());
    expect(calls).toHaveLength(0);
    expect(r.sent).toBe(0);
    expect(await escalatedAt("e1")).toBeNull();
  });

  it("waits out a custom delay that falls inside the lookahead", async () => {
    // 70 s old with a 120 s delay is due in 50 s: the sweep waits, then sends.
    await seedHousehold({ settings: { escalateAfterSec: 120 } });
    await seedEvent("e1", 70_000);
    const { send, calls } = fakeSend();
    const clock = fakeClock();
    await runSweep(db, send, clock);
    expect(clock.sleeps[0]).toBeGreaterThanOrEqual(49_000);
    expect(clock.sleeps[0]).toBeLessThanOrEqual(50_000);
    expect(calls).toHaveLength(1);
  });

  it("defaults to 60 s when the household has no settings", async () => {
    await seedHousehold();
    await seedEvent("e1", 70_000);
    const { send, calls } = fakeSend();
    await runSweep(db, send, fakeClock());
    expect(calls).toHaveLength(1);
  });

  it("abandons an event 11 min past due without sending", async () => {
    await seedHousehold();
    await seedEvent("e1", 60_000 + 660_000);
    const { send, calls } = fakeSend();
    const r = await runSweep(db, send, fakeClock());
    expect(r).toEqual({ sent: 0, unreached: 0, skipped: 0, abandoned: 1, failed: 0, emailFailed: 0 });
    expect(calls).toHaveLength(0);
    expect((await db.doc("households/h1/pushClaims/e1__escalation").get()).get("state")).toBe(
      "abandoned",
    );
    expect(await escalatedAt("e1")).toBeNull();
    expect((await db.doc("households/h1/events/e1").get()).get("escalationResult")).toBe("failed");
  });

  it("counts a no-devices escalation as unreached, once", async () => {
    await seedHousehold();
    await db.doc("households/h1/members/u2/devices/d3").delete();
    await seedEvent("e1", 70_000);
    const { send, calls } = fakeSend();
    const clock = fakeClock();
    expect(await runSweep(db, send, clock)).toEqual({ sent: 0, unreached: 1, skipped: 0, abandoned: 0, failed: 0, emailFailed: 0 });
    expect(await runSweep(db, send, clock)).toMatchObject({ sent: 0, unreached: 0 });
    expect(calls).toHaveLength(0);
  });

  it("does not re-abandon a stale event on the next run", async () => {
    await seedHousehold();
    await seedEvent("e1", 60_000 + 660_000);
    const { send, calls } = fakeSend();
    expect(await runSweep(db, send, fakeClock())).toMatchObject({ abandoned: 1 });
    expect(await runSweep(db, send, fakeClock())).toEqual({
      sent: 0,
      unreached: 0,
      skipped: 0,
      abandoned: 0,
      failed: 0,
      emailFailed: 0,
    });
    expect(calls).toHaveLength(0);
  });

  it("counts a failing send and still sends the other event", async () => {
    await seedHousehold();
    await seedEvent("bad", 70_000);
    await seedEvent("good", 80_000);
    const { send, calls } = fakeSend((m) => m.data?.eventId === "bad");
    const r = await runSweep(db, send, fakeClock());
    expect(r).toMatchObject({ sent: 1, failed: 1 });
    expect(calls).toHaveLength(2);
    expect(await escalatedAt("good")).toBeInstanceOf(Timestamp);
    expect(await escalatedAt("bad")).toBeNull();
  });

  it("sends once when two sweeps run in parallel", async () => {
    await seedHousehold();
    await seedEvent("e1", 70_000);
    const { send, calls } = fakeSend();
    const rs = await Promise.all([
      runSweep(db, send, fakeClock()),
      runSweep(db, send, fakeClock()),
    ]);
    expect(calls).toHaveLength(1);
    expect(rs.reduce((n, r) => n + r.sent, 0)).toBe(1);
  });
});
