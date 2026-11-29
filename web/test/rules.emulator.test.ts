// @vitest-environment node
// Real SDK + Auth and Firestore emulators + the real rules: the P05 repositories.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { deleteApp, initializeApp } from "firebase/app";
import { connectAuthEmulator, getAuth, signInAnonymously, signOut } from "firebase/auth";
import { connectFirestoreEmulator, getFirestore, terminate } from "firebase/firestore";
import { ensureHousehold } from "../src/household/household";
import { BUILTINS } from "../src/rules/builtins";
import type { CustomRuleInput, EventDoc, EventInput } from "../src/rules/model";
import {
  createCustomRule,
  deleteCustomRule,
  listRules,
  resetBuiltinOverride,
  setBuiltinOverride,
  updateCustomRule,
} from "../src/rules/rulesRepo";
import { ackEvent, createEvent, failOpenEvent, recordCloudVerdict, watchEvents } from "../src/rules/eventsRepo";
import { loadPresence, savePresence } from "../src/rules/presenceRepo";
import { deleteSource, listSources, saveSource } from "../src/rules/sourcesRepo";
import { authHost, firestoreHost } from "./emulatorHosts";

const app = initializeApp({ apiKey: "demo-key", projectId: "hearthguard-2026" }, "rules-emulator-test");
const auth = getAuth(app);
const db = getFirestore(app);
connectAuthEmulator(auth, `http://${authHost().host}:${authHost().port}`, { disableWarnings: true });
connectFirestoreEmulator(db, firestoreHost().host, firestoreHost().port);

let hid = "";
beforeAll(async () => {
  const { user } = await signInAnonymously(auth);
  await ensureHousehold(db, user);
  hid = user.uid;
});
afterAll(async () => {
  await signOut(auth);
  await terminate(db);
  await deleteApp(app);
});

const cat: CustomRuleInput = {
  name: "Cat on the counter",
  modality: "visual",
  detect: "A cat standing on the kitchen counter",
  sources: "all",
  severity: "info",
  actions: [{ type: "sound", sound: "bark", on: "detecting" }],
  cooldownSec: 30,
  confirmInCloud: false,
  enabled: true,
};

describe("rules repository (emulators)", () => {
  it("lists the 7 built-in defaults for a fresh household", async () => {
    expect(await listRules(db, hid)).toEqual(BUILTINS);
  });

  it("keeps earlier override fields when a later one changes another field", async () => {
    await setBuiltinOverride(db, hid, "baby-crying", { actions: [{ type: "siren" }] });
    await setBuiltinOverride(db, hid, "baby-crying", { enabled: false });
    const r = (await listRules(db, hid)).find((x) => x.id === "baby-crying");
    expect(r).toMatchObject({ enabled: false, actions: [{ type: "siren" }], cooldownSec: 300 });
  });

  it("resetBuiltinOverride restores the built-in default", async () => {
    await setBuiltinOverride(db, hid, "person-fallen", { enabled: false, cooldownSec: 10 });
    await resetBuiltinOverride(db, hid, "person-fallen");
    const r = (await listRules(db, hid)).find((x) => x.id === "person-fallen");
    expect(r).toEqual(BUILTINS.find((b) => b.id === "person-fallen"));
  });

  it("resetBuiltinOverride rejects a custom id", async () => {
    await expect(resetBuiltinOverride(db, hid, "abc123")).rejects.toThrow("unknown built-in: abc123");
  });

  it("refuses an override for an unknown built-in", async () => {
    await expect(setBuiltinOverride(db, hid, "unattended_fire", { enabled: false })).rejects.toThrow(
      "unknown built-in: unattended_fire",
    );
  });

  it("refuses invalid override actions before writing", async () => {
    await expect(
      setBuiltinOverride(db, hid, "smoke-alarm", { actions: [{ type: "fly" } as never] }),
    ).rejects.toThrow(/actions/);
  });

  it("stores, changes and clears a custom rule's short label (P91)", async () => {
    const plain = await createCustomRule(db, hid, cat);
    expect((await listRules(db, hid)).find((x) => x.id === plain)?.label).toBeUndefined();

    const id = await createCustomRule(db, hid, { ...cat, label: "Cat on counter" });
    expect((await listRules(db, hid)).find((x) => x.id === id)?.label).toBe("Cat on counter");
    await updateCustomRule(db, hid, id, { label: "Counter cat" });
    expect((await listRules(db, hid)).find((x) => x.id === id)?.label).toBe("Counter cat");
    await updateCustomRule(db, hid, id, { label: "" });
    expect((await listRules(db, hid)).find((x) => x.id === id)?.label).toBeUndefined();
  });

  it("creates, edits and deletes a custom rule", async () => {
    const id = await createCustomRule(db, hid, cat);
    let r = (await listRules(db, hid)).find((x) => x.id === id);
    expect(r).toMatchObject({ kind: "custom", name: "Cat on the counter", cooldownSec: 30 });

    await updateCustomRule(db, hid, id, { cooldownSec: 60 });
    r = (await listRules(db, hid)).find((x) => x.id === id);
    expect(r?.cooldownSec).toBe(60);

    await deleteCustomRule(db, hid, id);
    expect((await listRules(db, hid)).some((x) => x.id === id)).toBe(false);
  });

  it("refuses an invalid custom rule or patch", async () => {
    await expect(createCustomRule(db, hid, { ...cat, name: "" })).rejects.toThrow(/name/);
    const id = await createCustomRule(db, hid, cat);
    await expect(updateCustomRule(db, hid, id, { cooldownSec: -5 })).rejects.toThrow(/cooldownSec/);
  });

  it("refuses to delete a built-in", async () => {
    await expect(deleteCustomRule(db, hid, "smoke-alarm")).rejects.toThrow(/built-in/);
  });
});

const fire: EventInput = {
  ruleId: "unattended-fire",
  ruleName: "Unattended fire",
  ruleKind: "builtin",
  severity: "critical",
  modality: "visual",
  sourceId: "camA",
  sourceName: "Kitchen cam",
  room: "Kitchen",
  device: { match: true, confidence: 0.9, personPresent: false, note: "Flame on the stove", latencyMs: 5200 },
  cloud: null,
  status: "pending",
  alertText: null,
  actions: [{ type: "push" }, { type: "siren" }, { type: "escalate" }],
  unattended: true,
  snapshotPath: null,
  clipPath: null,
};

describe("events repository (emulators)", () => {
  it("creates, dismisses and acknowledges an event, and streams it", async () => {
    const id = await createEvent(db, hid, fire);
    await recordCloudVerdict(db, hid, id, { match: false, confidence: 0.1, note: "A lamp", latencyMs: 1500 }, "dismissed");
    await ackEvent(db, hid, id, hid, "false_alarm");

    const events = await new Promise<EventDoc[]>((resolve) => {
      const unsub = watchEvents(db, hid, (evs) => {
        const mine = evs.find((e) => e.id === id);
        // Wait for the server's copy: the ack is there and its timestamp resolved.
        if (mine?.ack?.at) {
          unsub();
          resolve(evs);
        }
      });
    });
    const e = events.find((x) => x.id === id)!;
    expect(e).toMatchObject({ status: "dismissed", ack: { by: hid, kind: "false_alarm" }, escalatedAt: null });
    expect(e.cloud).toEqual({ match: false, confidence: 0.1, note: "A lamp", latencyMs: 1500 });
    expect(e.createdAt).not.toBeNull();

    await expect(
      recordCloudVerdict(db, hid, id, { match: true, confidence: 0.9, note: "Fire", latencyMs: 1 }, "confirmed"),
    ).rejects.toMatchObject({ code: "permission-denied" });
  });
});

describe("events repository with unruly model output (emulators)", () => {
  it("still records the event when the model returns a long note and an out-of-range confidence", async () => {
    const id = await createEvent(db, hid, {
      ...fire,
      device: { match: true, confidence: 90, personPresent: false, note: "n".repeat(600), latencyMs: 5200 },
    });
    await recordCloudVerdict(db, hid, id, { match: true, confidence: 1.2, note: "c".repeat(700), latencyMs: 1 }, "confirmed", "a".repeat(800));
    expect(id).toBeTruthy();
  });
});

describe("presence repository (emulators)", () => {
  it("saves rooms whose names contain a slash", async () => {
    await savePresence(db, hid, [{ room: "Garage/Workshop", lastPersonSeenAt: 1_700_000_000_000, lastSourceId: "camG" }]);
    expect(await loadPresence(db, hid)).toContainEqual({
      room: "Garage/Workshop",
      lastPersonSeenAt: 1_700_000_000_000,
      lastSourceId: "camG",
    });
  });

  it("round-trips room presence", async () => {
    await savePresence(db, hid, [
      { room: "Kitchen", lastPersonSeenAt: 1_700_000_000_000, lastSourceId: "camA" },
      { room: "Living Room", lastPersonSeenAt: null, lastSourceId: null },
    ]);
    const docs = await loadPresence(db, hid);
    expect(docs).toEqual(
      expect.arrayContaining([
        { room: "Kitchen", lastPersonSeenAt: 1_700_000_000_000, lastSourceId: "camA" },
        { room: "Living Room", lastPersonSeenAt: null, lastSourceId: null },
      ]),
    );
    expect(docs.filter((d) => d.room === "Kitchen")).toHaveLength(1);
  });
});

describe("sources repository (emulators)", () => {
  it("saves, lists, updates and deletes a source", async () => {
    const id = await saveSource(db, hid, { name: "Kitchen cam", room: "Kitchen", kind: "local", modalities: ["video"] });
    expect(await listSources(db, hid)).toEqual([
      { id, name: "Kitchen cam", room: "Kitchen", kind: "local", modalities: ["video"] },
    ]);
    await saveSource(db, hid, { id, name: "Stove cam", room: "Kitchen", kind: "local", modalities: ["video"] });
    expect((await listSources(db, hid))[0].name).toBe("Stove cam");
    await deleteSource(db, hid, id);
    expect(await listSources(db, hid)).toEqual([]);
  });
});

describe("fail-open (emulators)", () => {
  it("confirms a pending event without a cloud verdict, and the status is then final", async () => {
    const id = await createEvent(db, hid, fire);
    await failOpenEvent(db, hid, id, "f".repeat(800));
    await expect(
      recordCloudVerdict(db, hid, id, { match: false, confidence: 0.1, note: "late", latencyMs: 1 }, "dismissed"),
    ).rejects.toMatchObject({ code: "permission-denied" });
  });

  it("records why the cloud was skipped with the fail-open write (P62)", async () => {
    const id = await createEvent(db, hid, fire);
    await failOpenEvent(db, hid, id, "Fire", "paused");
    const seen = await new Promise<string | null | undefined>((resolve) => {
      const off = watchEvents(db, hid, (evs) => {
        const e = evs.find((x) => x.id === id);
        if (e?.status === "confirmed") {
          off();
          resolve(e.cloudSkipped);
        }
      });
    });
    expect(seen).toBe("paused");
  });
});
