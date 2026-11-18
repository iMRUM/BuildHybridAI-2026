import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { initializeApp, getApps } from "firebase-admin/app";
import { getFirestore, Timestamp, type Firestore } from "firebase-admin/firestore";
import type { BatchResponse, MulticastMessage } from "firebase-admin/messaging";
import { notifyEvent } from "../src/notify.js";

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

    expect(await notifyEvent(db, send, "h1", "e1")).toBe("claimed-elsewhere");
    expect(calls).toHaveLength(1);
  });

  it("concurrent invocations send once", async () => {
    const { send, calls } = fakeSend();
    const results = await Promise.all([
      notifyEvent(db, send, "h1", "e1"),
      notifyEvent(db, send, "h1", "e1"),
    ]);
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
  });

  it("skips an event that does not need a push", async () => {
    await db.doc("households/h1/events/e1").update({ status: "pending" });
    const { send, calls } = fakeSend();
    expect(await notifyEvent(db, send, "h1", "e1")).toBe("skipped");
    expect(calls).toHaveLength(0);
    expect((await db.doc("households/h1/pushClaims/e1").get()).exists).toBe(false);
  });
});
