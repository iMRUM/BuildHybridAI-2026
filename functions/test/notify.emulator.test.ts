import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { logger } from "firebase-functions";
import { initializeApp, getApps } from "firebase-admin/app";
import { getFirestore, Timestamp, type Firestore } from "firebase-admin/firestore";
import type { BatchResponse, MulticastMessage } from "firebase-admin/messaging";
import { abandonEscalation, notifyEvent, releaseLease } from "../src/notify.js";
import { handleEventWritten } from "../src/onEvent.js";

const PROJECT = "hearthguard-2026";
let db: Firestore;

type Outcome = true | string; // true = delivered, string = error code

/** A fake FCM send: records each call and answers per token from `outcome`. */
function fakeSend(outcome: (token: string) => Outcome = () => true) {
  const calls: MulticastMessage[] = [];
  const send = async (m: MulticastMessage): Promise<BatchResponse> => {
    calls.push(m);
    const responses = m.tokens.map((t) => {
      const o = outcome(t);
      return o === true
        ? { success: true, messageId: `msg-${t}` }
        : { success: false, error: { code: o, message: o } as never };
    });
    const successCount = responses.filter((r) => r.success).length;
    return { responses, successCount, failureCount: responses.length - successCount };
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

async function seed() {
  const h = db.doc("households/h1");
  await h.set({ members: { u1: "primary", u2: "secondary" } });
  await h.collection("members/u1/devices").doc("d1").set({ token: "t1" });
  await h.collection("members/u1/devices").doc("d2").set({ token: "t2" });
  await h.collection("members/u2/devices").doc("d3").set({ token: "t3" });
  await h.collection("events").doc("e1").set({
    ruleName: "Unattended fire",
    room: "Kitchen",
    alertText: "Smoke near the stove",
    status: "confirmed",
    actions: [{ type: "push" }],
    notifiedAt: null,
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

describe("notifyEvent", () => {
  it("sends once to primaries only and stamps notifiedAt", async () => {
    const { send, calls } = fakeSend();
    expect(await notifyEvent(db, send, "h1", "e1")).toBe("sent");
    expect(calls).toHaveLength(1);
    expect([...calls[0].tokens].sort()).toEqual(["t1", "t2"]);

    const ev = await db.doc("households/h1/events/e1").get();
    expect(ev.get("notifiedAt")).toBeInstanceOf(Timestamp);
    const claim = await db.doc("households/h1/pushClaims/e1").get();
    expect(claim.get("state")).toBe("sent");

    expect(await notifyEvent(db, send, "h1", "e1")).toBe("already-sent");
    expect(calls).toHaveLength(1);
  });

  it("concurrent invocations send once", async () => {
    const { send: base, calls } = fakeSend();
    // Hold the winner's send until the loser has returned, so the loser always meets a
    // live `sending` lease (not a finished `sent` claim). The emulator's locking can
    // otherwise make the loser wait out the whole winner.
    let loserDone!: () => void;
    const loserReturned = new Promise<void>((r) => (loserDone = r));
    const send = async (m: MulticastMessage) => {
      await loserReturned;
      return base(m);
    };
    const run = () =>
      notifyEvent(db, send, "h1", "e1").then((r) => {
        if (r !== "sent") loserDone();
        return r;
      });
    const results = await Promise.all([run(), run()]);
    expect(calls).toHaveLength(1);
    expect([...results].sort()).toEqual(["claimed-elsewhere", "sent"]);
  });

  it("prunes dead tokens", async () => {
    const { send } = fakeSend((t) =>
      t === "t2" ? "messaging/registration-token-not-registered" : true,
    );
    expect(await notifyEvent(db, send, "h1", "e1")).toBe("sent");
    expect((await db.doc("households/h1/members/u1/devices/d2").get()).exists).toBe(false);
    expect((await db.doc("households/h1/members/u1/devices/d1").get()).exists).toBe(true);
  });

  it("throws on all-transient failure and lets a retry re-claim after the lease", async () => {
    const now = Date.now();
    const failing = fakeSend(() => "messaging/internal-error");
    await expect(notifyEvent(db, failing.send, "h1", "e1", now)).rejects.toThrow();
    expect((await db.doc("households/h1/events/e1").get()).get("notifiedAt")).toBeNull();
    // Transient failures keep every device doc.
    expect((await db.doc("households/h1/members/u1/devices/d1").get()).exists).toBe(true);
    expect((await db.doc("households/h1/members/u1/devices/d2").get()).exists).toBe(true);
    // The lease is released, so a fast trigger retry is not refused as claimed-elsewhere.
    expect((await db.doc("households/h1/pushClaims/e1").get()).exists).toBe(false);

    const ok = fakeSend();
    expect(await notifyEvent(db, ok.send, "h1", "e1", now + 61_000)).toBe("sent");
    expect(ok.calls).toHaveLength(1);
  });

  it("no devices → no-devices, notifiedAt stamped", async () => {
    await db.doc("households/h1/members/u1/devices/d1").delete();
    await db.doc("households/h1/members/u1/devices/d2").delete();
    const { send, calls } = fakeSend();
    expect(await notifyEvent(db, send, "h1", "e1")).toBe("no-devices");
    expect(calls).toHaveLength(0);
    expect((await db.doc("households/h1/events/e1").get()).get("notifiedAt")).toBeInstanceOf(
      Timestamp,
    );
    expect((await db.doc("households/h1/pushClaims/e1").get()).get("state")).toBe("sent");
    expect((await db.doc("households/h1/events/e1").get()).get("notifyResult")).toBe("no-devices");
    expect(await notifyEvent(db, send, "h1", "e1")).toBe("already-sent");
    expect(calls).toHaveLength(0);
  });

  it("a primary push that reaches a device records notifyResult sent (P61)", async () => {
    const { send } = fakeSend();
    expect(await notifyEvent(db, send, "h1", "e1")).toBe("sent");
    expect((await db.doc("households/h1/events/e1").get()).get("notifyResult")).toBe("sent");
  });

  it("the primary push writes no recipients map (P60)", async () => {
    const { send } = fakeSend();
    expect(await notifyEvent(db, send, "h1", "e1")).toBe("sent");
    expect((await db.doc("households/h1/events/e1").get()).get("escalationRecipients")).toBeUndefined();
  });

  it("skips an event that does not need a push", async () => {
    await db.doc("households/h1/events/e1").update({ status: "pending" });
    const { send, calls } = fakeSend();
    expect(await notifyEvent(db, send, "h1", "e1")).toBe("skipped");
    expect(calls).toHaveLength(0);
    expect((await db.doc("households/h1/pushClaims/e1").get()).exists).toBe(false);
  });

  it("returns already-sent when notifiedAt is set even without a claim", async () => {
    await db.doc("households/h1/events/e1").update({ notifiedAt: Timestamp.now() });
    const { send, calls } = fakeSend();
    expect(await notifyEvent(db, send, "h1", "e1")).toBe("already-sent");
    expect(calls).toHaveLength(0);
  });

  it("returns claimed-elsewhere for a live sending lease", async () => {
    const now = Date.now();
    await db.doc("households/h1/pushClaims/e1").set({
      state: "sending",
      leaseUntil: Timestamp.fromMillis(now + 30_000),
    });
    const { send, calls } = fakeSend();
    expect(await notifyEvent(db, send, "h1", "e1", now)).toBe("claimed-elsewhere");
    expect(calls).toHaveLength(0);
  });

  it("send throwing releases the lease, and an immediate retry re-claims", async () => {
    const now = Date.now();
    const boom = async (): Promise<BatchResponse> => {
      throw new Error("network down");
    };
    await expect(notifyEvent(db, boom, "h1", "e1", now)).rejects.toThrow("network down");
    expect((await db.doc("households/h1/pushClaims/e1").get()).exists).toBe(false);
    expect((await db.doc("households/h1/events/e1").get()).get("notifiedAt")).toBeNull();

    const ok = fakeSend();
    expect(await notifyEvent(db, ok.send, "h1", "e1", now + 1)).toBe("sent");
    expect(ok.calls).toHaveLength(1);
  });

  it("re-claims and sends over a stale sending claim whose lease expired", async () => {
    const now = Date.now();
    await db.doc("households/h1/pushClaims/e1").set({
      state: "sending",
      leaseUntil: Timestamp.fromMillis(now - 1),
    });
    const { send, calls } = fakeSend();
    expect(await notifyEvent(db, send, "h1", "e1", now)).toBe("sent");
    expect(calls).toHaveLength(1);
    expect((await db.doc("households/h1/pushClaims/e1").get()).get("state")).toBe("sent");
  });

  it("a stale owner's failure does not delete a newer sent claim", async () => {
    const t0 = Date.now();
    const newer = fakeSend();
    // A's send is slow: while it is in flight, A's lease expires and B re-claims and sends.
    const slowFailing = async (m: MulticastMessage): Promise<BatchResponse> => {
      expect(await notifyEvent(db, newer.send, "h1", "e1", t0 + 61_000)).toBe("sent");
      return fakeSend(() => "messaging/internal-error").send(m);
    };
    await expect(notifyEvent(db, slowFailing, "h1", "e1", t0)).rejects.toThrow();
    const claim = await db.doc("households/h1/pushClaims/e1").get();
    expect(claim.get("state")).toBe("sent");
    expect(newer.calls).toHaveLength(1);
  });
});

describe("releaseLease", () => {
  const ref = () => db.doc("households/h1/pushClaims/e1");

  it("deletes the claim when this owner's lease is still the current one", async () => {
    const mine = Timestamp.fromMillis(1_000_000);
    await ref().set({ state: "sending", leaseUntil: mine });
    await releaseLease(db, ref(), mine);
    expect((await ref().get()).exists).toBe(false);
  });

  it("leaves a newer sending claim intact", async () => {
    const mine = Timestamp.fromMillis(1_000_000);
    const theirs = Timestamp.fromMillis(2_000_000);
    await ref().set({ state: "sending", leaseUntil: theirs });
    await releaseLease(db, ref(), mine);
    const snap = await ref().get();
    expect(snap.get("state")).toBe("sending");
    expect((snap.get("leaseUntil") as Timestamp).isEqual(theirs)).toBe(true);
  });

  it("never deletes a sent claim, even with a matching lease", async () => {
    const mine = Timestamp.fromMillis(1_000_000);
    await ref().set({ state: "sent", leaseUntil: mine });
    await releaseLease(db, ref(), mine);
    expect((await ref().get()).get("state")).toBe("sent");
  });
});

describe("notifyEvent escalation", () => {
  const esc = { kind: "escalation" as const, afterSec: 60 };
  beforeEach(async () => {
    await db.doc("households/h1/events/e1").update({
      actions: [{ type: "escalate" }],
      ack: null,
      escalatedAt: null,
    });
  });

  it("sends to secondaries only, stamps escalatedAt, leaves notifiedAt", async () => {
    const { send, calls } = fakeSend();
    expect(await notifyEvent(db, send, "h1", "e1", Date.now(), esc)).toBe("sent");
    expect(calls).toHaveLength(1);
    expect(calls[0].tokens).toEqual(["t3"]);
    expect(calls[0].webpush?.notification?.title).toBe("Backup alert: Unattended fire — Kitchen");
    const ev = await db.doc("households/h1/events/e1").get();
    expect(ev.get("escalatedAt")).toBeInstanceOf(Timestamp);
    expect(ev.get("escalationResult")).toBe("sent");
    expect(ev.get("notifiedAt")).toBeNull();
    expect((await db.doc("households/h1/pushClaims/e1__escalation").get()).get("state")).toBe(
      "sent",
    );
  });

  it("skips an acknowledged event", async () => {
    await db.doc("households/h1/events/e1").update({ ack: { by: "u1" } });
    const { send, calls } = fakeSend();
    expect(await notifyEvent(db, send, "h1", "e1", Date.now(), esc)).toBe("skipped");
    expect(calls).toHaveLength(0);
    expect((await db.doc("households/h1/events/e1").get()).get("escalatedAt")).toBeNull();
  });

  it("two concurrent calls send once", async () => {
    const { send: base, calls } = fakeSend();
    let loserDone!: () => void;
    const loserReturned = new Promise<void>((r) => (loserDone = r));
    const send = async (m: MulticastMessage) => {
      await loserReturned;
      return base(m);
    };
    const run = () =>
      notifyEvent(db, send, "h1", "e1", Date.now(), esc).then((r) => {
        if (r !== "sent") loserDone();
        return r;
      });
    const results = await Promise.all([run(), run()]);
    expect(calls).toHaveLength(1);
    expect([...results].sort()).toEqual(["claimed-elsewhere", "sent"]);
  });

  it("is not blocked by a sent primary claim", async () => {
    await db.doc("households/h1/pushClaims/e1").set({ state: "sent" });
    const { send, calls } = fakeSend();
    expect(await notifyEvent(db, send, "h1", "e1", Date.now(), esc)).toBe("sent");
    expect(calls).toHaveLength(1);
  });

  it("returns abandoned after abandonEscalation, without sending", async () => {
    await abandonEscalation(db, "h1", "e1");
    expect((await db.doc("households/h1/pushClaims/e1__escalation").get()).get("state")).toBe(
      "abandoned",
    );
    const { send, calls } = fakeSend();
    expect(await notifyEvent(db, send, "h1", "e1", Date.now(), esc)).toBe("abandoned");
    expect(calls).toHaveLength(0);
  });

  it("abandonEscalation leaves a sent claim alone and does not log", async () => {
    const { send } = fakeSend();
    await notifyEvent(db, send, "h1", "e1", Date.now(), esc);
    const spy = vi.spyOn(logger, "error").mockImplementation(() => {});
    await abandonEscalation(db, "h1", "e1");
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
    expect((await db.doc("households/h1/pushClaims/e1__escalation").get()).get("state")).toBe(
      "sent",
    );
  });

  it("abandonEscalation twice changes and logs only once", async () => {
    const spy = vi.spyOn(logger, "error").mockImplementation(() => {});
    expect(await abandonEscalation(db, "h1", "e1")).toBe(true);
    expect(await abandonEscalation(db, "h1", "e1")).toBe(false);
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
    expect((await db.doc("households/h1/pushClaims/e1__escalation").get()).get("state")).toBe(
      "abandoned",
    );
  });

  it("no secondaries gives no-devices and stamps escalatedAt", async () => {
    await db.doc("households/h1").set({ members: { u1: "primary" } });
    const { send, calls } = fakeSend();
    expect(await notifyEvent(db, send, "h1", "e1", Date.now(), esc)).toBe("no-devices");
    expect(calls).toHaveLength(0);
    const ev = await db.doc("households/h1/events/e1").get();
    expect(ev.get("escalatedAt")).toBeInstanceOf(Timestamp);
    expect(ev.get("escalationResult")).toBe("no-devices");
    expect(ev.get("notifyResult")).toBeUndefined();
    expect(await notifyEvent(db, send, "h1", "e1", Date.now(), esc)).toBe("already-sent");
    expect(calls).toHaveLength(0);
  });

  it("secondary without a device token gives no-devices", async () => {
    await db.doc("households/h1/members/u2/devices/d3").delete();
    const { send, calls } = fakeSend();
    expect(await notifyEvent(db, send, "h1", "e1", Date.now(), esc)).toBe("no-devices");
    expect(calls).toHaveLength(0);
    expect((await db.doc("households/h1/events/e1").get()).get("escalationResult")).toBe(
      "no-devices",
    );
  });

  it("abandonEscalation records failed on the event", async () => {
    vi.spyOn(logger, "error").mockImplementation(() => {});
    expect(await abandonEscalation(db, "h1", "e1")).toBe(true);
    vi.restoreAllMocks();
    const ev = await db.doc("households/h1/events/e1").get();
    expect(ev.get("escalationResult")).toBe("failed");
    expect(ev.get("escalatedAt")).toBeNull();
  });

  it("abandonEscalation does not overwrite a sent result", async () => {
    const { send } = fakeSend();
    expect(await notifyEvent(db, send, "h1", "e1", Date.now(), esc)).toBe("sent");
    await db.doc("households/h1/pushClaims/e1__escalation").delete(); // a claim lost, the event kept
    vi.spyOn(logger, "error").mockImplementation(() => {});
    await abandonEscalation(db, "h1", "e1");
    vi.restoreAllMocks();
    expect((await db.doc("households/h1/events/e1").get()).get("escalationResult")).toBe("sent");
  });

  it("records each backup's outcome: one reached, one with no phone (P60)", async () => {
    await db.doc("households/h1").set({ members: { u1: "primary", u2: "secondary", u3: "secondary" } });
    const { send } = fakeSend();
    expect(await notifyEvent(db, send, "h1", "e1", Date.now(), esc)).toBe("sent");
    const ev = await db.doc("households/h1/events/e1").get();
    expect(ev.get("escalationResult")).toBe("sent");
    expect(ev.get("escalationRecipients")).toEqual({ u2: "sent", u3: "no-devices" });
  });

  it("a backup whose only send failed is failed while another is sent (P60)", async () => {
    await db.doc("households/h1").set({ members: { u1: "primary", u2: "secondary", u3: "secondary" } });
    await db.doc("households/h1/members/u3/devices/d4").set({ token: "t4" });
    const { send } = fakeSend((t) => (t === "t4" ? "messaging/internal-error" : true));
    expect(await notifyEvent(db, send, "h1", "e1", Date.now(), esc)).toBe("sent");
    expect((await db.doc("households/h1/events/e1").get()).get("escalationRecipients")).toEqual({
      u2: "sent",
      u3: "failed",
    });
  });

  it("a backup with one failed and one delivered phone is sent (P60)", async () => {
    await db.doc("households/h1/members/u2/devices/d5").set({ token: "t5" });
    const { send } = fakeSend((t) => (t === "t5" ? "messaging/internal-error" : true));
    expect(await notifyEvent(db, send, "h1", "e1", Date.now(), esc)).toBe("sent");
    expect((await db.doc("households/h1/events/e1").get()).get("escalationRecipients")).toEqual({ u2: "sent" });
  });

  it("no device records every backup as no-devices; no secondaries records an empty map (P60)", async () => {
    await db.doc("households/h1/members/u2/devices/d3").delete();
    const { send } = fakeSend();
    expect(await notifyEvent(db, send, "h1", "e1", Date.now(), esc)).toBe("no-devices");
    expect((await db.doc("households/h1/events/e1").get()).get("escalationRecipients")).toEqual({ u2: "no-devices" });

    await db.doc("households/h1").set({ members: { u1: "primary" } });
    await db.doc("households/h1/events/e2").set({
      ruleName: "Unattended fire", room: "Kitchen", alertText: null, status: "confirmed",
      actions: [{ type: "escalate" }], notifiedAt: null, ack: null, escalatedAt: null,
    });
    expect(await notifyEvent(db, send, "h1", "e2", Date.now(), esc)).toBe("no-devices");
    expect((await db.doc("households/h1/events/e2").get()).get("escalationRecipients")).toEqual({});
  });

  it("abandonEscalation does not write failed on an event acked meanwhile (P52 minor)", async () => {
    await db.doc("households/h1/events/e1").update({ ack: { by: "u1", at: Timestamp.now(), kind: "seen" } });
    vi.spyOn(logger, "error").mockImplementation(() => {});
    await abandonEscalation(db, "h1", "e1");
    vi.restoreAllMocks();
    expect((await db.doc("households/h1/events/e1").get()).get("escalationResult")).toBeUndefined();
  });

  it("abandonEscalation does not write a recipients map (P60)", async () => {
    vi.spyOn(logger, "error").mockImplementation(() => {});
    await abandonEscalation(db, "h1", "e1");
    vi.restoreAllMocks();
    expect((await db.doc("households/h1/events/e1").get()).get("escalationRecipients")).toBeUndefined();
  });

  it("abandonEscalation on a missing event creates nothing", async () => {
    vi.spyOn(logger, "error").mockImplementation(() => {});
    await abandonEscalation(db, "h1", "nope");
    vi.restoreAllMocks();
    expect((await db.doc("households/h1/events/nope").get()).exists).toBe(false);
  });
});

describe("handleEventWritten (P34 voice check-in)", () => {
  const ev = () => db.doc("households/h1/events/e1");
  const after = async () => (await ev().get()).data() as never;
  beforeEach(async () => {
    await clear();
    await seed();
    await ev().update({
      actions: [{ type: "push" }, { type: "escalate" }],
      ack: null,
      escalatedAt: null,
      notifiedAt: Timestamp.now(),
    });
    await db.doc("households/h1/pushClaims/e1").set({ state: "sent" });
  });

  it("escalates at once on needs-help, and a later sweep-style call does not resend", async () => {
    await ev().update({ checkin: { outcome: "needs-help", transcript: "help", at: Timestamp.now() } });
    const { send, calls } = fakeSend();
    await handleEventWritten(db, send, "h1", "e1", await after());
    expect(calls).toHaveLength(1);
    expect(calls[0].tokens).toEqual(["t3"]);
    expect(calls[0].webpush?.notification?.body).toBe("Asked for help at the voice check-in. Smoke near the stove");
    expect((await ev().get()).get("escalatedAt")).toBeInstanceOf(Timestamp);
    expect(await notifyEvent(db, send, "h1", "e1", Date.now(), { kind: "escalation", afterSec: 60 })).toBe("already-sent");
    expect(calls).toHaveLength(1);
  });

  it("escalates at once on no-answer", async () => {
    await ev().update({ checkin: { outcome: "no-answer", transcript: "", at: Timestamp.now() } });
    const { send, calls } = fakeSend();
    await handleEventWritten(db, send, "h1", "e1", await after());
    expect(calls).toHaveLength(1);
    expect(calls[0].tokens).toEqual(["t3"]);
  });

  it("never escalates after ok, not even from the sweep", async () => {
    await ev().update({ checkin: { outcome: "ok", transcript: "I'm fine", at: Timestamp.now() } });
    const { send, calls } = fakeSend();
    await handleEventWritten(db, send, "h1", "e1", await after());
    expect(await notifyEvent(db, send, "h1", "e1", Date.now(), { kind: "escalation", afterSec: 60 })).toBe("skipped");
    expect(calls).toHaveLength(0);
  });

  it("does not escalate early when a primary already acknowledged", async () => {
    await ev().update({
      ack: { by: "u1", at: Timestamp.now(), kind: "seen" },
      checkin: { outcome: "no-answer", transcript: "", at: Timestamp.now() },
    });
    const { send, calls } = fakeSend();
    await handleEventWritten(db, send, "h1", "e1", await after());
    expect(calls).toHaveLength(0);
  });

  it("escalates at once even while another invocation still holds the primary push, then asks for a retry", async () => {
    await ev().update({
      notifiedAt: null,
      checkin: { outcome: "no-answer", transcript: "", at: Timestamp.now() },
    });
    await db
      .doc("households/h1/pushClaims/e1")
      .set({ state: "sending", leaseUntil: Timestamp.fromMillis(Date.now() + 60_000) });
    const { send, calls } = fakeSend();
    await expect(handleEventWritten(db, send, "h1", "e1", await after())).rejects.toThrow(/retrying/);
    expect(calls).toHaveLength(1);
    expect(calls[0].tokens).toEqual(["t3"]);
    expect((await ev().get()).get("escalatedAt")).toBeInstanceOf(Timestamp);
  });

  it("still sends the primary push for a new confirmed event", async () => {
    await ev().update({ notifiedAt: null });
    await db.doc("households/h1/pushClaims/e1").delete();
    const { send, calls } = fakeSend();
    await handleEventWritten(db, send, "h1", "e1", await after());
    expect(calls).toHaveLength(1);
    expect(calls[0].tokens.sort()).toEqual(["t1", "t2"]);
  });
});
