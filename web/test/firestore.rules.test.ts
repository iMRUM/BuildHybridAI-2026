// @vitest-environment node
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from "firebase/firestore";
import { firestoreHost } from "./emulatorHosts";

let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "hearthguard-2026",
    firestore: {
      rules: readFileSync(new URL("../../firestore.rules", import.meta.url), "utf8"),
      ...firestoreHost(),
    },
  });
});
afterAll(async () => env?.cleanup());
beforeEach(async () => env.clearFirestore());

const google = (uid: string) =>
  env.authenticatedContext(uid, { firebase: { sign_in_provider: "google.com" } }).firestore();
const anon = (uid: string) =>
  env.authenticatedContext(uid, { firebase: { sign_in_provider: "anonymous" } }).firestore();

const household = (uid: string, anonymous: boolean) => ({
  ownerUid: uid,
  members: { [uid]: "primary" },
  anonymous,
  createdAt: serverTimestamp(),
});

describe("households", () => {
  it("lets a user read their own household before it exists", async () => {
    await assertSucceeds(getDoc(doc(google("alice"), "households/alice")));
  });

  it("lets a Google user create and read their own household", async () => {
    const db = google("alice");
    await assertSucceeds(setDoc(doc(db, "households/alice"), household("alice", false)));
    await assertSucceeds(getDoc(doc(db, "households/alice")));
  });

  it("lets a guest create their own household flagged anonymous", async () => {
    await assertSucceeds(setDoc(doc(anon("guest"), "households/guest"), household("guest", true)));
  });

  it("rejects a wrong anonymous flag", async () => {
    await assertFails(setDoc(doc(anon("guest"), "households/guest"), household("guest", false)));
    await assertFails(setDoc(doc(google("alice"), "households/alice"), household("alice", true)));
  });

  it("hides a household from other users", async () => {
    await assertSucceeds(setDoc(doc(google("alice"), "households/alice"), household("alice", false)));
    await assertFails(getDoc(doc(google("bob"), "households/alice")));
  });

  it("rejects creating someone else's household", async () => {
    await assertFails(setDoc(doc(google("alice"), "households/bob"), household("bob", false)));
    await assertFails(setDoc(doc(google("alice"), "households/bob"), household("alice", false)));
  });

  it("rejects extra members at create", async () => {
    await assertFails(
      setDoc(doc(google("alice"), "households/alice"), {
        ...household("alice", false),
        members: { alice: "primary", bob: "primary" },
      }),
    );
  });

  it("rejects extra keys at create", async () => {
    await assertFails(
      setDoc(doc(google("alice"), "households/alice"), { ...household("alice", false), foo: 1 }),
    );
  });

  it("rejects a client-chosen createdAt", async () => {
    await assertFails(
      setDoc(doc(google("alice"), "households/alice"), { ...household("alice", false), createdAt: new Date(0) }),
    );
  });

  it("lets a user create a household with the primary role", async () => {
    await assertSucceeds(
      setDoc(doc(google("alice"), "households/alice"), { ...household("alice", false), members: { alice: "primary" } }),
    );
  });

  it("rejects creating yourself as secondary or with an unknown role", async () => {
    for (const role of ["secondary", "admin"]) {
      await assertFails(
        setDoc(doc(google("alice"), "households/alice"), { ...household("alice", false), members: { alice: role } }),
      );
    }
  });

  it("denies changing fixed fields and deleting", async () => {
    const db = google("alice");
    await assertSucceeds(setDoc(doc(db, "households/alice"), household("alice", false)));
    await assertFails(updateDoc(doc(db, "households/alice"), { anonymous: true }));
    await assertFails(updateDoc(doc(db, "households/alice"), { ownerUid: "bob" }));
    await assertFails(deleteDoc(doc(db, "households/alice")));
  });

  it("denies signed-out access", async () => {
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), "households/alice")));
  });
});

// ---------- P05: household members and subcollections ----------

// h1: alice primary, sam secondary. h2: legacy P03 household, olga as "owner".
async function seed() {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, "households/alice"), {
      ownerUid: "alice",
      members: { alice: "primary", sam: "secondary" },
      anonymous: false,
      createdAt: Timestamp.now(),
    });
    await setDoc(doc(db, "households/olga"), {
      ownerUid: "olga",
      members: { olga: "owner" },
      anonymous: false,
      createdAt: Timestamp.now(),
    });
  });
}

const alice = () => google("alice");
const sam = () => google("sam");
const mallory = () => google("mallory");
const olga = () => google("olga");

describe("household settings", () => {
  beforeEach(seed);

  it("lets a primary change the unattended window", async () => {
    await assertSucceeds(updateDoc(doc(alice(), "households/alice"), { "settings.unattendedWindowSec": 300 }));
  });

  it("rejects an out-of-range or fractional window", async () => {
    await assertFails(updateDoc(doc(alice(), "households/alice"), { "settings.unattendedWindowSec": 10 }));
    await assertFails(updateDoc(doc(alice(), "households/alice"), { "settings.unattendedWindowSec": 3601 }));
    await assertFails(updateDoc(doc(alice(), "households/alice"), { "settings.escalateAfterSec": 30.5 }));
  });

  it("rejects unknown settings keys", async () => {
    await assertFails(updateDoc(doc(alice(), "households/alice"), { "settings.foo": 1 }));
  });

  it("denies a secondary changing settings", async () => {
    await assertFails(updateDoc(doc(sam(), "households/alice"), { "settings.escalateAfterSec": 120 }));
  });

  it("denies anyone changing the members map", async () => {
    await assertFails(updateDoc(doc(alice(), "households/alice"), { "members.mallory": "primary" }));
    await assertFails(updateDoc(doc(sam(), "households/alice"), { "members.sam": "primary" }));
  });

  it("treats a legacy owner as primary", async () => {
    await assertSucceeds(updateDoc(doc(olga(), "households/olga"), { "settings.escalateAfterSec": 120 }));
  });

  it("lets a secondary read the household", async () => {
    await assertSucceeds(getDoc(doc(sam(), "households/alice")));
  });
});

describe("member profiles", () => {
  beforeEach(seed);
  const profile = () => ({ displayName: "Sam", updatedAt: serverTimestamp() });

  it("lets a member write their own profile and others in the household read it", async () => {
    await assertSucceeds(setDoc(doc(sam(), "households/alice/members/sam"), profile()));
    await assertSucceeds(getDoc(doc(alice(), "households/alice/members/sam")));
  });

  it("denies writing another member's profile", async () => {
    await assertFails(setDoc(doc(sam(), "households/alice/members/alice"), profile()));
  });

  it("denies a non-member a profile in the household", async () => {
    await assertFails(setDoc(doc(mallory(), "households/alice/members/mallory"), profile()));
    await assertFails(getDoc(doc(mallory(), "households/alice/members/sam")));
  });

  it("rejects extra keys, including a role or email", async () => {
    await assertFails(setDoc(doc(sam(), "households/alice/members/sam"), { ...profile(), role: "primary" }));
    await assertFails(setDoc(doc(sam(), "households/alice/members/sam"), { ...profile(), email: "sam-address" }));
  });

  it("allows the P111 email opt-in flag as a boolean", async () => {
    await assertSucceeds(setDoc(doc(sam(), "households/alice/members/sam"), { ...profile(), emailAlerts: true }));
    await assertFails(setDoc(doc(sam(), "households/alice/members/sam"), { ...profile(), emailAlerts: "yes" }));
  });

  it("lets a member toggle their own opt-in without rewriting the name", async () => {
    await assertSucceeds(setDoc(doc(sam(), "households/alice/members/sam"), profile()));
    await assertSucceeds(updateDoc(doc(sam(), "households/alice/members/sam"), { emailAlerts: true, updatedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(doc(sam(), "households/alice/members/sam"), { emailAlerts: false, updatedAt: serverTimestamp() }));
  });

  it("denies setting another member's opt-in", async () => {
    await assertSucceeds(setDoc(doc(alice(), "households/alice/members/alice"), profile()));
    await assertFails(updateDoc(doc(sam(), "households/alice/members/alice"), { emailAlerts: true, updatedAt: serverTimestamp() }));
  });

  it("rejects an empty or 61-char name", async () => {
    await assertFails(setDoc(doc(sam(), "households/alice/members/sam"), { ...profile(), displayName: "" }));
    await assertFails(setDoc(doc(sam(), "households/alice/members/sam"), { ...profile(), displayName: "x".repeat(61) }));
  });
});

const source = (extra: Record<string, unknown> = {}) => ({
  name: "Kitchen cam",
  room: "Kitchen",
  kind: "local",
  modalities: ["video", "audio"],
  createdAt: serverTimestamp(),
  updatedAt: serverTimestamp(),
  ...extra,
});

describe("sources", () => {
  beforeEach(seed);

  it("lets a primary create, update and delete a source", async () => {
    const ref = doc(alice(), "households/alice/sources/camA");
    await assertSucceeds(setDoc(ref, source()));
    await assertSucceeds(updateDoc(ref, { name: "Stove cam", updatedAt: serverTimestamp() }));
    await assertSucceeds(deleteDoc(ref));
  });

  it("denies a secondary writing a source but lets them read", async () => {
    await assertSucceeds(setDoc(doc(alice(), "households/alice/sources/camA"), source()));
    await assertFails(setDoc(doc(sam(), "households/alice/sources/camB"), source()));
    await assertSucceeds(getDoc(doc(sam(), "households/alice/sources/camA")));
  });

  it("hides sources from non-members", async () => {
    await assertFails(getDoc(doc(mallory(), "households/alice/sources/camA")));
    await assertFails(getDocs(collection(mallory(), "households/alice/sources")));
  });

  it("rejects a bad kind, a long name, bad modalities or extra keys", async () => {
    const ref = doc(alice(), "households/alice/sources/camA");
    await assertFails(setDoc(ref, source({ room: "   " })));
    await assertFails(setDoc(ref, source({ name: "  " })));
    await assertFails(setDoc(ref, source({ kind: "usb" })));
    await assertFails(setDoc(ref, source({ name: "x".repeat(61) })));
    await assertFails(setDoc(ref, source({ modalities: [] })));
    await assertFails(setDoc(ref, source({ modalities: ["smell"] })));
    await assertFails(setDoc(ref, source({ foo: 1 })));
  });

  it("keeps createdAt fixed on update", async () => {
    const ref = doc(alice(), "households/alice/sources/camA");
    await assertSucceeds(setDoc(ref, source()));
    await assertFails(updateDoc(ref, { createdAt: Timestamp.fromMillis(0), updatedAt: serverTimestamp() }));
  });
});

const customRule = (extra: Record<string, unknown> = {}) => ({
  kind: "custom",
  name: "Cat on the counter",
  modality: "visual",
  detect: "A cat standing on the kitchen counter",
  sources: "all",
  severity: "info",
  actions: [{ type: "sound", sound: "bark", on: "detecting" }],
  cooldownSec: 30,
  confirmInCloud: false,
  enabled: true,
  createdAt: serverTimestamp(),
  updatedAt: serverTimestamp(),
  ...extra,
});

describe("rules", () => {
  beforeEach(seed);
  const override = (extra: Record<string, unknown> = {}) => ({ kind: "builtin", updatedAt: serverTimestamp(), ...extra });

  it("lets a primary override a built-in, partially", async () => {
    const ref = doc(alice(), "households/alice/rules/unattended-fire");
    await assertSucceeds(setDoc(ref, override({ enabled: false })));
    await assertSucceeds(setDoc(ref, override({ actions: [{ type: "siren" }] }), { merge: true }));
  });

  it("lets a primary override the stove-left-on built-in", async () => {
    const ref = doc(alice(), "households/alice/rules/stove-left-on");
    await assertSucceeds(setDoc(ref, override({ enabled: true, sources: ["cam1"] })));
  });

  it("rejects an override for an unknown built-in id", async () => {
    await assertFails(setDoc(doc(alice(), "households/alice/rules/unattended_fire"), override({ enabled: false })));
  });

  it("rejects changing a built-in's prompt or severity", async () => {
    const ref = doc(alice(), "households/alice/rules/smoke-alarm");
    await assertFails(setDoc(ref, override({ detect: "anything" })));
    await assertFails(setDoc(ref, override({ severity: "info" })));
  });

  it("never deletes a built-in", async () => {
    const ref = doc(alice(), "households/alice/rules/smoke-alarm");
    await assertSucceeds(setDoc(ref, override({ enabled: false })));
    await assertFails(deleteDoc(ref));
  });

  it("lets a primary create, edit and delete a custom rule", async () => {
    const ref = doc(alice(), "households/alice/rules/cat1");
    await assertSucceeds(setDoc(ref, customRule()));
    await assertSucceeds(updateDoc(ref, { cooldownSec: 60, updatedAt: serverTimestamp() }));
    await assertSucceeds(deleteDoc(ref));
  });

  it("rejects a custom rule that takes a built-in id", async () => {
    await assertFails(setDoc(doc(alice(), "households/alice/rules/smoke-alarm"), customRule()));
  });

  it("rejects turning a custom rule into a built-in", async () => {
    const ref = doc(alice(), "households/alice/rules/cat1");
    await assertSucceeds(setDoc(ref, customRule()));
    await assertFails(updateDoc(ref, { kind: "builtin", updatedAt: serverTimestamp() }));
  });

  it("denies a secondary writing rules but lets them read", async () => {
    await assertSucceeds(setDoc(doc(alice(), "households/alice/rules/cat1"), customRule()));
    await assertFails(setDoc(doc(sam(), "households/alice/rules/cat2"), customRule()));
    await assertFails(setDoc(doc(sam(), "households/alice/rules/smoke-alarm"), override({ enabled: false })));
    await assertSucceeds(getDocs(collection(sam(), "households/alice/rules")));
  });

  it("hides rules from non-members", async () => {
    await assertFails(getDocs(collection(mallory(), "households/alice/rules")));
  });

  it("accepts an optional short label of at most 24 characters (P91)", async () => {
    const ref = doc(alice(), "households/alice/rules/cat1");
    await assertSucceeds(setDoc(ref, customRule({ label: "Cat on counter" })));
    await assertSucceeds(updateDoc(ref, { label: "Cat on the counter", updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(ref, { label: "x".repeat(25), updatedAt: serverTimestamp() }));
    await assertFails(setDoc(doc(alice(), "households/alice/rules/cat2"), customRule({ label: "" })));
  });

  it("accepts a speak action", async () => {
    const ref = doc(alice(), "households/alice/rules/cat1");
    await assertSucceeds(setDoc(ref, customRule({ actions: [{ type: "speak", text: "Off the counter!", on: "detecting" }] })));
  });

  it("rejects bad actions", async () => {
    const ref = doc(alice(), "households/alice/rules/cat1");
    await assertFails(setDoc(ref, customRule({ actions: [{ type: "speak", text: "", on: "hub" }] })));
    await assertFails(setDoc(ref, customRule({ actions: [{ type: "speak", text: "   ", on: "hub" }] })));
    await assertFails(setDoc(ref, customRule({ actions: [{ type: "speak", text: "x".repeat(121), on: "hub" }] })));
    await assertFails(setDoc(ref, customRule({ actions: [{ type: "speak", text: "Hi", on: "phone" }] })));
    await assertFails(setDoc(ref, customRule({ actions: [{ type: "speak", text: "Hi", on: "hub", x: 1 }] })));
    await assertFails(setDoc(ref, customRule({ actions: Array.from({ length: 7 }, () => ({ type: "push" })) })));
    await assertFails(setDoc(ref, customRule({ actions: [{ type: "fly" }] })));
    await assertFails(setDoc(ref, customRule({ actions: [{ type: "sound", sound: "bark", on: "phone" }] })));
    await assertFails(setDoc(ref, customRule({ actions: [{ type: "push", x: 1 }] })));
  });

  it("rejects bad fields", async () => {
    const ref = doc(alice(), "households/alice/rules/cat1");
    await assertFails(setDoc(ref, customRule({ detect: "x".repeat(301) })));
    await assertFails(setDoc(ref, customRule({ severity: "high" })));
    await assertFails(setDoc(ref, customRule({ cooldownSec: -1 })));
    await assertFails(setDoc(ref, customRule({ sources: "some" })));
    await assertFails(setDoc(ref, customRule({ sources: [1] })));
    await assertFails(setDoc(ref, customRule({ foo: 1 })));
  });

  it("lets a legacy owner create a custom rule", async () => {
    await assertSucceeds(setDoc(doc(olga(), "households/olga/rules/cat1"), customRule()));
  });
});

const event = (extra: Record<string, unknown> = {}) => ({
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
  createdAt: serverTimestamp(),
  ack: null,
  notifiedAt: null,
  escalatedAt: null,
  ...extra,
});
const cloud = { match: true, confidence: 0.95, note: "Smoke rising", latencyMs: 1800 };

describe("events", () => {
  beforeEach(seed);
  const ref = (db = alice()) => doc(db, "households/alice/events/e1");

  it("lets a primary create an event and members read the feed", async () => {
    await assertSucceeds(setDoc(ref(), event()));
    await assertSucceeds(getDocs(query(collection(sam(), "households/alice/events"), orderBy("createdAt", "desc"))));
  });

  it("denies a secondary or non-member creating events, and hides them from non-members", async () => {
    await assertFails(setDoc(ref(sam()), event()));
    await assertFails(setDoc(ref(mallory()), event()));
    await assertSucceeds(setDoc(ref(), event()));
    await assertFails(getDoc(ref(mallory())));
  });

  it("rejects client-set escalation, notification, ack or createdAt at create", async () => {
    await assertFails(setDoc(ref(), event({ escalatedAt: serverTimestamp() })));
    await assertFails(setDoc(ref(), event({ notifiedAt: serverTimestamp() })));
    await assertFails(setDoc(ref(), event({ ack: { by: "alice", at: serverTimestamp(), kind: "seen" } })));
    await assertFails(setDoc(ref(), event({ createdAt: Timestamp.fromMillis(0) })));
  });

  it("rejects a dismissed status or bad shapes at create", async () => {
    await assertFails(setDoc(ref(), event({ status: "dismissed" })));
    await assertFails(setDoc(ref(), event({ severity: "high" })));
    await assertFails(setDoc(ref(), event({ device: { match: true } })));
    await assertFails(setDoc(ref(), event({ alertText: "x".repeat(501) })));
    await assertFails(setDoc(ref(), event({ snapshotPath: "households/bob/snap.jpg" })));
    await assertFails(setDoc(ref(), event({ foo: 1 })));
  });

  describe("cloud boxes (P74)", () => {
    const box = "r|flame|100,200,300,400";
    const person = "p|a person label of 24 c|0,0,1000,1000";

    it("accepts boxes on a cloud-vision create and on the confirm update", async () => {
      await assertSucceeds(setDoc(ref(), event({ device: null, cloud: { ...cloud, boxes: `${box};${person}` }, status: "confirmed" })));
      const e2 = doc(alice(), "households/alice/events/e2");
      await assertSucceeds(setDoc(e2, event()));
      await assertSucceeds(updateDoc(e2, { cloud: { ...cloud, boxes: Array(8).fill(person).join(";") }, status: "confirmed", alertText: "Fire" }));
      await assertFails(updateDoc(e2, { cloud: { ...cloud, boxes: person } }));
    });

    // Every later update re-checks the whole event, so the boxes count against the 1000-expression
    // limit on each one. The costliest strings encodeBoxes writes: 8 boxes, 24-character
    // non-ASCII labels (it drops emoji: 8 emoji labels went over the limit in a probe).
    const widest = Array(8).fill(`p|${"火".repeat(24)}|1000,1000,1000,1000`).join(";");

    it("accepts the widest boxes, then the snapshot path, a primary ack and a secondary ack", async () => {
      await assertSucceeds(setDoc(ref(), event({ device: null, cloud: { ...cloud, boxes: widest }, status: "confirmed" })));
      await assertSucceeds(updateDoc(ref(), { snapshotPath: "households/alice/events/e1/snapshot.jpg" }));
      await assertSucceeds(updateDoc(ref(), { clipPath: "households/alice/events/e1/clip.webm" }));
      await assertSucceeds(updateDoc(ref(), { ack: { by: "alice", at: serverTimestamp(), kind: "seen" } }));
      const e2 = doc(alice(), "households/alice/events/e2");
      await assertSucceeds(setDoc(e2, event()));
      await assertSucceeds(updateDoc(e2, { cloud: { ...cloud, boxes: widest }, status: "confirmed", alertText: "Fire" }));
      await assertSucceeds(updateDoc(doc(sam(), "households/alice/events/e2"), { ack: { by: "sam", at: serverTimestamp(), kind: "false_alarm" } }));
    });

    it("refuses zero-padded coordinates and accepts a plain 0 (P75)", async () => {
      await assertSucceeds(setDoc(ref(), event()));
      await assertFails(updateDoc(ref(), { cloud: { ...cloud, boxes: "r|flame|0100,0,200,300" }, status: "confirmed", alertText: "Fire" }));
      await assertFails(updateDoc(ref(), { cloud: { ...cloud, boxes: `${box};p|person|00,0,10,10` }, status: "confirmed", alertText: "Fire" }));
      await assertSucceeds(updateDoc(ref(), { cloud: { ...cloud, boxes: "r|flame|0,0,200,300" }, status: "confirmed", alertText: "Fire" }));
    });

    it("still accepts a verdict without boxes", async () => {
      await assertSucceeds(setDoc(ref(), event()));
      await assertSucceeds(updateDoc(ref(), { cloud, status: "dismissed" }));
    });

    it("refuses bad boxes", async () => {
      await assertSucceeds(setDoc(ref(), event()));
      const bad: unknown[] = [
        Array(9).fill(box).join(";"),
        "r|flame|-1,0,10,10",
        "r|flame|0,0,10,1001",
        "r|flame|0,0,10.5,10",
        "r|flame|0,0,10",
        "c|flame|0,0,10,10",
        `r|${"x".repeat(25)}|0,0,10,10`,
        "r||0,0,10,10",
        "r|a|b|0,0,10,10",
        `${box};`,
        "",
        [box],
        { label: "flame", box: [0, 0, 10, 10], kind: "rule" },
      ];
      for (const boxes of bad) await assertFails(updateDoc(ref(), { cloud: { ...cloud, boxes }, status: "confirmed" }));
    });
  });

  it("records the cloud verdict once and then the status is final", async () => {
    await assertSucceeds(setDoc(ref(), event()));
    await assertSucceeds(updateDoc(ref(), { cloud, status: "confirmed", alertText: "Smoke in the Kitchen" }));
    await assertFails(updateDoc(ref(), { status: "dismissed" }));
    await assertFails(updateDoc(ref(), { cloud: { ...cloud, match: false } }));
    await assertFails(updateDoc(ref(), { status: "pending" }));
  });

  it("lets the hub fail open: pending → confirmed with alert text and no cloud verdict", async () => {
    await assertSucceeds(setDoc(ref(), event()));
    await assertSucceeds(updateDoc(ref(), { status: "confirmed", alertText: "Possible fire in the Kitchen" }));
    await assertFails(updateDoc(ref(), { status: "dismissed" }));
  });

  it("lets a secondary acknowledge once, as themself", async () => {
    await assertSucceeds(setDoc(ref(), event()));
    await assertFails(updateDoc(ref(sam()), { ack: { by: "alice", at: serverTimestamp(), kind: "seen" } }));
    await assertFails(updateDoc(ref(sam()), { ack: { by: "sam", at: serverTimestamp(), kind: "maybe" } }));
    await assertSucceeds(updateDoc(ref(sam()), { ack: { by: "sam", at: serverTimestamp(), kind: "seen" } }));
    await assertFails(updateDoc(ref(alice()), { ack: { by: "alice", at: serverTimestamp(), kind: "false_alarm" } }));
  });

  it("denies a secondary changing anything but the ack", async () => {
    await assertSucceeds(setDoc(ref(), event()));
    await assertFails(updateDoc(ref(sam()), { alertText: "nothing" }));
    await assertFails(updateDoc(ref(sam()), { cloud, status: "dismissed" }));
  });

  it("denies clients setting escalation fields or fixed fields after create", async () => {
    await assertSucceeds(setDoc(ref(), event()));
    await assertFails(updateDoc(ref(), { escalatedAt: serverTimestamp() }));
    await assertFails(updateDoc(ref(), { notifiedAt: serverTimestamp() }));
    await assertFails(updateDoc(ref(), { severity: "info" }));
    await assertFails(updateDoc(ref(), { ruleId: "baby-crying" }));
  });

  it("lets members acknowledge an event that carries escalationResult (P52)", async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(
        doc(ctx.firestore(), "households/alice/events/e1"),
        event({ status: "confirmed", createdAt: Timestamp.now(), escalatedAt: Timestamp.now(), escalationResult: "no-devices" }),
      );
      await setDoc(
        doc(ctx.firestore(), "households/alice/events/e2"),
        event({ status: "confirmed", createdAt: Timestamp.now(), escalationResult: "failed" }),
      );
    });
    await assertSucceeds(updateDoc(ref(), { ack: { by: "alice", at: serverTimestamp(), kind: "seen" } }));
    await assertSucceeds(
      updateDoc(doc(sam(), "households/alice/events/e2"), { ack: { by: "sam", at: serverTimestamp(), kind: "seen" } }),
    );
  });

  it("rejects escalationResult from a client (P52)", async () => {
    await assertFails(setDoc(ref(), event({ escalationResult: "sent" })));
    await assertSucceeds(setDoc(ref(), event()));
    await assertFails(updateDoc(ref(), { escalationResult: "sent" }));
    await assertFails(updateDoc(ref(sam()), { escalationResult: "sent" }));
  });

  it("lets members acknowledge an event that carries escalationRecipients (P60)", async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(
        doc(ctx.firestore(), "households/alice/events/e1"),
        event({
          status: "confirmed",
          createdAt: Timestamp.now(),
          escalatedAt: Timestamp.now(),
          escalationResult: "sent",
          escalationRecipients: { sam: "sent", bob: "no-devices" },
        }),
      );
      await setDoc(
        doc(ctx.firestore(), "households/alice/events/e2"),
        event({
          status: "confirmed",
          createdAt: Timestamp.now(),
          escalatedAt: Timestamp.now(),
          escalationResult: "sent",
          escalationRecipients: { sam: "sent" },
        }),
      );
    });
    await assertSucceeds(updateDoc(ref(), { ack: { by: "alice", at: serverTimestamp(), kind: "seen" } }));
    await assertSucceeds(
      updateDoc(doc(sam(), "households/alice/events/e2"), { ack: { by: "sam", at: serverTimestamp(), kind: "seen" } }),
    );
  });

  it("lets members acknowledge an event whose escalationRecipients has more than 50 entries (P64)", async () => {
    const many = Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`u${i}`, "sent"]));
    await env.withSecurityRulesDisabled(async (ctx) => {
      for (const id of ["e1", "e2"]) {
        await setDoc(
          doc(ctx.firestore(), `households/alice/events/${id}`),
          event({
            status: "confirmed",
            createdAt: Timestamp.now(),
            escalatedAt: Timestamp.now(),
            escalationResult: "sent",
            escalationRecipients: many,
          }),
        );
      }
    });
    await assertSucceeds(updateDoc(ref(), { ack: { by: "alice", at: serverTimestamp(), kind: "seen" } }));
    await assertSucceeds(
      updateDoc(doc(sam(), "households/alice/events/e2"), { ack: { by: "sam", at: serverTimestamp(), kind: "seen" } }),
    );
  });

  it("rejects escalationRecipients from a client (P60)", async () => {
    await assertFails(setDoc(ref(), event({ escalationRecipients: {} })));
    await assertSucceeds(setDoc(ref(), event()));
    await assertFails(updateDoc(ref(), { escalationRecipients: { sam: "sent" } }));
    await assertFails(updateDoc(ref(sam()), { escalationRecipients: { sam: "sent" } }));
  });

  it("lets members acknowledge an event that carries notifyResult (P61)", async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(
        doc(ctx.firestore(), "households/alice/events/e1"),
        event({ status: "confirmed", createdAt: Timestamp.now(), notifiedAt: Timestamp.now(), notifyResult: "no-devices" }),
      );
      await setDoc(
        doc(ctx.firestore(), "households/alice/events/e2"),
        event({ status: "confirmed", createdAt: Timestamp.now(), notifiedAt: Timestamp.now(), notifyResult: "sent" }),
      );
    });
    await assertSucceeds(updateDoc(ref(), { ack: { by: "alice", at: serverTimestamp(), kind: "seen" } }));
    await assertSucceeds(
      updateDoc(doc(sam(), "households/alice/events/e2"), { ack: { by: "sam", at: serverTimestamp(), kind: "seen" } }),
    );
  });

  it("rejects notifyResult from a client (P61)", async () => {
    await assertFails(setDoc(ref(), event({ notifyResult: "sent" })));
    await assertSucceeds(setDoc(ref(), event()));
    await assertFails(updateDoc(ref(), { notifyResult: "no-devices" }));
    await assertFails(updateDoc(ref(sam()), { notifyResult: "no-devices" }));
  });

  it("lets a primary record why the cloud was skipped, only with pending → confirmed (P62)", async () => {
    await assertSucceeds(setDoc(ref(), event()));
    await assertSucceeds(updateDoc(ref(), { status: "confirmed", alertText: "Fire", cloudSkipped: "limit" }));
    await assertFails(updateDoc(ref(), { cloudSkipped: "paused" }));
    const e2 = (db = alice()) => doc(db, "households/alice/events/e2");
    await assertSucceeds(setDoc(e2(), event()));
    await assertFails(updateDoc(e2(), { cloudSkipped: "limit" }));
    await assertFails(updateDoc(e2(), { status: "confirmed", cloudSkipped: "later" }));
    await assertFails(updateDoc(e2(), { status: "dismissed", cloudSkipped: "limit" }));
    await assertFails(updateDoc(e2(sam()), { status: "confirmed", cloudSkipped: "paused" }));
    await assertSucceeds(updateDoc(e2(), { status: "confirmed", cloudSkipped: null }));
    await assertSucceeds(updateDoc(e2(sam()), { ack: { by: "sam", at: serverTimestamp(), kind: "seen" } }));
  });

  it("refuses a cloud verdict and cloudSkipped in one write (P68)", async () => {
    await assertSucceeds(setDoc(ref(), event()));
    await assertFails(updateDoc(ref(), { cloud, status: "confirmed", alertText: "Fire", cloudSkipped: "limit" }));
    await assertSucceeds(updateDoc(ref(), { cloud, status: "confirmed", alertText: "Fire", cloudSkipped: null }));
    const e2 = doc(alice(), "households/alice/events/e2");
    await assertSucceeds(setDoc(e2, event()));
    await assertSucceeds(updateDoc(e2, { status: "confirmed", alertText: "Fire", cloudSkipped: "limit" }));
    await assertFails(updateDoc(e2, { cloud })); // nor a verdict after a skip
  });

  it("rejects cloudSkipped at create (P62)", async () => {
    await assertFails(setDoc(ref(), event({ cloudSkipped: "limit" })));
    await assertFails(setDoc(ref(), event({ status: "confirmed", cloudSkipped: "paused" })));
  });

  it("allows a snapshot path inside the household", async () => {
    await assertSucceeds(setDoc(ref(), event()));
    await assertSucceeds(updateDoc(ref(), { snapshotPath: "households/alice/snapshots/e1.jpg" }));
  });

  it("never deletes an event", async () => {
    await assertSucceeds(setDoc(ref(), event()));
    await assertFails(deleteDoc(ref()));
  });

  describe("voice check-in (P34)", () => {
    const checkin = (extra: Record<string, unknown> = {}) => ({
      checkin: { outcome: "ok", transcript: "I'm fine", at: serverTimestamp(), ...extra },
    });

    it("lets a primary record the check-in once", async () => {
      await assertSucceeds(setDoc(ref(), event({ status: "confirmed" })));
      await assertSucceeds(updateDoc(ref(), checkin()));
      await assertFails(updateDoc(ref(), checkin({ outcome: "needs-help" })));
    });

    it("denies a secondary recording the check-in", async () => {
      await assertSucceeds(setDoc(ref(), event({ status: "confirmed" })));
      await assertFails(updateDoc(ref(sam()), checkin()));
    });

    it("rejects bad check-in shapes", async () => {
      await assertSucceeds(setDoc(ref(), event({ status: "confirmed" })));
      await assertFails(updateDoc(ref(), checkin({ outcome: "maybe" })));
      await assertFails(updateDoc(ref(), checkin({ transcript: "x".repeat(201) })));
      await assertFails(updateDoc(ref(), checkin({ at: Timestamp.fromMillis(0) })));
      await assertFails(updateDoc(ref(), checkin({ extra: 1 })));
      await assertSucceeds(updateDoc(ref(), checkin({ outcome: "no-answer", transcript: "" })));
    });

    it("rejects a check-in set at create", async () => {
      await assertFails(setDoc(ref(), event({ status: "confirmed", ...checkin() })));
    });

    it("keeps events without a check-in updatable as before", async () => {
      await assertSucceeds(setDoc(ref(), event({ status: "confirmed" })));
      await assertSucceeds(updateDoc(ref(sam()), { ack: { by: "sam", at: serverTimestamp(), kind: "seen" } }));
    });
  });
});

describe("presence", () => {
  beforeEach(seed);
  const presence = (extra: Record<string, unknown> = {}) => ({
    room: "Kitchen",
    lastPersonSeenAt: Timestamp.fromMillis(1_700_000_000_000),
    lastSourceId: "camA",
    updatedAt: serverTimestamp(),
    ...extra,
  });

  it("lets a primary write a room's presence and members read it", async () => {
    await assertSucceeds(setDoc(doc(alice(), "households/alice/presence/kitchen"), presence()));
    await assertSucceeds(getDoc(doc(sam(), "households/alice/presence/kitchen")));
  });

  it("accepts a never-seen room", async () => {
    await assertSucceeds(
      setDoc(doc(alice(), "households/alice/presence/hall"), presence({ room: "Hall", lastPersonSeenAt: null, lastSourceId: null })),
    );
  });

  it("denies secondaries and non-members writing, and non-members reading", async () => {
    await assertFails(setDoc(doc(sam(), "households/alice/presence/kitchen"), presence()));
    await assertFails(setDoc(doc(mallory(), "households/alice/presence/kitchen"), presence()));
    await assertFails(getDoc(doc(mallory(), "households/alice/presence/kitchen")));
  });

  it("rejects bad shapes", async () => {
    const ref = doc(alice(), "households/alice/presence/kitchen");
    await assertFails(setDoc(ref, presence({ lastPersonSeenAt: "yesterday" })));
    await assertFails(setDoc(ref, presence({ room: "" })));
    await assertFails(setDoc(ref, presence({ room: "   " })));
    await assertFails(setDoc(ref, presence({ foo: 1 })));
  });
});

describe("devices and push claims", () => {
  const seed = () =>
    env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "households/alice"), {
        ownerUid: "alice",
        members: { alice: "primary", bob: "secondary" },
        anonymous: false,
        createdAt: Timestamp.now(),
      });
    });
  const dev = () => ({
    token: "tok",
    userAgent: "ua",
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  it("lets a member register their own device", async () => {
    await seed();
    await assertSucceeds(setDoc(doc(google("alice"), "households/alice/members/alice/devices/t1"), dev()));
    await assertSucceeds(setDoc(doc(google("bob"), "households/alice/members/bob/devices/t1"), dev()));
  });

  it("refuses another member's device path", async () => {
    await seed();
    await assertFails(setDoc(doc(google("bob"), "households/alice/members/alice/devices/t1"), dev()));
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "households/alice/members/alice/devices/t1"), {
        token: "tok", userAgent: "ua", createdAt: Timestamp.now(), updatedAt: Timestamp.now(),
      });
    });
    await assertFails(getDoc(doc(google("bob"), "households/alice/members/alice/devices/t1")));
  });

  it("refuses non-members and bad shapes", async () => {
    await seed();
    await assertFails(setDoc(doc(google("carol"), "households/alice/members/carol/devices/t1"), dev()));
    const db = google("alice");
    const path = "households/alice/members/alice/devices/t1";
    await assertFails(setDoc(doc(db, path), { ...dev(), token: "x".repeat(4097) }));
    await assertFails(setDoc(doc(db, path), { ...dev(), x: 1 }));
    await assertFails(setDoc(doc(db, path), { ...dev(), createdAt: Timestamp.fromMillis(1000) }));
  });

  it("allows re-registering the same device", async () => {
    await seed();
    const ref = doc(google("alice"), "households/alice/members/alice/devices/t1");
    await assertSucceeds(setDoc(ref, dev()));
    await assertSucceeds(updateDoc(ref, { updatedAt: serverTimestamp(), token: "tok2" }));
    await assertFails(updateDoc(ref, { updatedAt: serverTimestamp(), createdAt: Timestamp.fromMillis(1000) }));
  });

  it("denies all client access to pushClaims", async () => {
    await seed();
    const ref = doc(google("alice"), "households/alice/pushClaims/e1");
    await assertFails(getDoc(ref));
    await assertFails(setDoc(ref, { a: 1 }));
  });

  it("denies all client access to emailTests (P118 rate limit)", async () => {
    await seed();
    const ref = doc(google("alice"), "households/alice/emailTests/alice");
    await assertFails(getDoc(ref));
    await assertFails(setDoc(ref, { sent: [] }));
  });
});

describe("webrtc sessions", () => {
  beforeEach(async () => {
    await seed();
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      const base = { room: "Hall", modalities: ["video"], createdAt: Timestamp.now(), updatedAt: Timestamp.now() };
      await setDoc(doc(db, "households/alice/sources/phoneA"), { ...base, name: "Phone A", kind: "webrtc" });
      await setDoc(doc(db, "households/alice/sources/camA"), { ...base, name: "Cam A", kind: "local" });
    });
  });

  const cur = (src: string) => `households/alice/sources/${src}/session/current`;
  const nodeC = (id: string) => `households/alice/sources/phoneA/nodeCandidates/${id}`;
  const hubC = (id: string) => `households/alice/sources/phoneA/hubCandidates/${id}`;
  const session = (nodeUid: string, extra: Record<string, unknown> = {}) => ({
    sessionId: "s1",
    offer: { type: "offer", sdp: "v=0 offer" },
    answer: null,
    nodeUid,
    camera: "rear",
    restart: 0,
    updatedAt: serverTimestamp(),
    ...extra,
  });
  const cand = (extra: Record<string, unknown> = {}) => ({
    sessionId: "s1",
    restart: 0,
    candidate: "candidate:1 1 udp 1 1.2.3.4 5 typ host",
    sdpMid: "0",
    sdpMLineIndex: 0,
    createdAt: serverTimestamp(),
    ...extra,
  });
  const answerPatch = () => ({ answer: { type: "answer", sdp: "v=0 answer" }, updatedAt: serverTimestamp() });

  it("lets a member create a session on a webrtc source with their own uid", async () => {
    await assertSucceeds(setDoc(doc(alice(), cur("phoneA")), session("alice")));
    await assertSucceeds(setDoc(doc(sam(), cur("phoneA")), session("sam", { sessionId: "s2" })));
  });

  it("rejects a session on a non-webrtc source or with another uid", async () => {
    await assertFails(setDoc(doc(alice(), cur("camA")), session("alice")));
    await assertFails(setDoc(doc(alice(), cur("phoneA")), session("sam")));
  });

  it("lets only a primary write the answer", async () => {
    await assertSucceeds(setDoc(doc(sam(), cur("phoneA")), session("sam")));
    await assertFails(updateDoc(doc(sam(), cur("phoneA")), answerPatch()));
    await assertFails(
      updateDoc(doc(alice(), cur("phoneA")), { answer: { type: "offer", sdp: "x" }, updatedAt: serverTimestamp() }),
    );
    await assertFails(updateDoc(doc(alice(), cur("phoneA")), { ...answerPatch(), camera: "front" }));
    await assertSucceeds(updateDoc(doc(alice(), cur("phoneA")), answerPatch()));
  });

  it("rejects a second answer on an answered session; the restart path still works", async () => {
    const ref = doc(sam(), cur("phoneA"));
    await assertSucceeds(setDoc(ref, session("sam")));
    await assertSucceeds(updateDoc(doc(alice(), cur("phoneA")), answerPatch()));
    await assertFails(
      updateDoc(doc(alice(), cur("phoneA")), { answer: { type: "answer", sdp: "v=0 other" }, updatedAt: serverTimestamp() }),
    );
    await assertSucceeds(
      updateDoc(ref, { restart: 1, answer: null, offer: { type: "offer", sdp: "v=0 new" }, updatedAt: serverTimestamp() }),
    );
    await assertSucceeds(updateDoc(doc(alice(), cur("phoneA")), answerPatch()));
  });

  it("hides sessions and candidates from non-members", async () => {
    await assertSucceeds(setDoc(doc(sam(), cur("phoneA")), session("sam")));
    await assertSucceeds(getDoc(doc(alice(), cur("phoneA"))));
    await assertFails(getDoc(doc(mallory(), cur("phoneA"))));
    await assertFails(setDoc(doc(mallory(), cur("phoneA")), session("mallory", { sessionId: "s9" })));
    await assertFails(setDoc(doc(mallory(), nodeC("c1")), cand()));
    await assertFails(setDoc(doc(mallory(), hubC("c1")), cand()));
    await assertFails(getDoc(doc(mallory(), nodeC("c1"))));
  });

  it("allows an ICE restart by the node with a higher restart and answer reset", async () => {
    const ref = doc(sam(), cur("phoneA"));
    await assertSucceeds(setDoc(ref, session("sam")));
    await assertSucceeds(updateDoc(doc(alice(), cur("phoneA")), answerPatch()));
    const restart = { restart: 1, answer: null, offer: { type: "offer", sdp: "v=0 new" }, updatedAt: serverTimestamp() };
    await assertSucceeds(updateDoc(ref, restart));
    await assertFails(updateDoc(ref, { ...restart, restart: 1 }));
    await assertFails(updateDoc(ref, { ...restart, restart: 0 }));
  });

  it("rejects changing nodeUid on the same session", async () => {
    await assertSucceeds(setDoc(doc(sam(), cur("phoneA")), session("sam")));
    await assertFails(
      updateDoc(doc(alice(), cur("phoneA")), {
        nodeUid: "alice",
        restart: 1,
        answer: null,
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it("lets a new sessionId replace another member's session", async () => {
    await assertSucceeds(setDoc(doc(alice(), cur("phoneA")), session("alice")));
    await assertSucceeds(setDoc(doc(sam(), cur("phoneA")), session("sam", { sessionId: "s2" })));
  });

  it("lets a member create node candidates but only a primary create hub candidates", async () => {
    await assertSucceeds(setDoc(doc(sam(), nodeC("c1")), cand()));
    await assertFails(setDoc(doc(sam(), hubC("c1")), cand()));
    await assertSucceeds(setDoc(doc(alice(), hubC("c1")), cand()));
    await assertSucceeds(setDoc(doc(sam(), nodeC("c2")), cand({ sdpMid: null, sdpMLineIndex: null })));
  });

  it("rejects malformed candidates and candidate updates", async () => {
    const n = (id: string) => doc(sam(), nodeC(id));
    await assertFails(setDoc(n("a"), cand({ extra: 1 })));
    await assertFails(setDoc(n("b"), cand({ candidate: "x".repeat(1001) })));
    await assertFails(setDoc(n("c"), cand({ sdpMLineIndex: 17 })));
    await assertFails(setDoc(n("d"), cand({ createdAt: Timestamp.fromMillis(0) })));
    await assertSucceeds(setDoc(n("e"), cand()));
    await assertFails(updateDoc(n("e"), { candidate: "y" }));
  });

  it("lets a member delete candidates and the session", async () => {
    await assertSucceeds(setDoc(doc(alice(), cur("phoneA")), session("alice")));
    await assertSucceeds(setDoc(doc(alice(), nodeC("c1")), cand()));
    await assertSucceeds(setDoc(doc(alice(), hubC("c1")), cand()));
    await assertSucceeds(deleteDoc(doc(sam(), nodeC("c1"))));
    await assertSucceeds(deleteDoc(doc(sam(), hubC("c1"))));
    await assertSucceeds(deleteDoc(doc(sam(), cur("phoneA"))));
  });

  it("bounds sessionId at 64 chars", async () => {
    await assertFails(setDoc(doc(alice(), cur("phoneA")), session("alice", { sessionId: "s".repeat(65) })));
    await assertSucceeds(setDoc(doc(alice(), cur("phoneA")), session("alice", { sessionId: "s".repeat(64) })));
    await assertFails(setDoc(doc(alice(), nodeC("big")), cand({ sessionId: "s".repeat(65) })));
  });

  it("rejects an ICE restart by a member who is not the session's node", async () => {
    await assertSucceeds(setDoc(doc(alice(), cur("phoneA")), session("alice")));
    await assertFails(
      updateDoc(doc(sam(), cur("phoneA")), {
        restart: 1,
        answer: null,
        offer: { type: "offer", sdp: "v=0 new" },
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it("rejects a replacing session with restart above 0 or a non-null answer", async () => {
    await assertSucceeds(setDoc(doc(alice(), cur("phoneA")), session("alice")));
    await assertFails(setDoc(doc(sam(), cur("phoneA")), session("sam", { sessionId: "s2", restart: 1 })));
    await assertFails(
      setDoc(doc(sam(), cur("phoneA")), session("sam", { sessionId: "s2", answer: { type: "answer", sdp: "v=0" } })),
    );
  });

  it("rejects creating a session when the parent source is missing", async () => {
    await assertFails(setDoc(doc(alice(), cur("ghost")), session("alice")));
  });

  it("rejects an oversized offer or an unknown camera", async () => {
    const ref = doc(alice(), cur("phoneA"));
    await assertFails(setDoc(ref, session("alice", { offer: { type: "offer", sdp: "x".repeat(20001) } })));
    await assertFails(setDoc(ref, session("alice", { camera: "side" })));
    await assertSucceeds(setDoc(ref, session("alice", { offer: { type: "offer", sdp: "x".repeat(20000) } })));
  });
});

describe("other paths under a household", () => {
  beforeEach(seed);
  it("are denied", async () => {
    await assertFails(setDoc(doc(alice(), "households/alice/secrets/x"), { a: 1 }));
    await assertFails(getDoc(doc(alice(), "households/alice/secrets/x")));
  });
});

describe("everything else", () => {
  it("is denied", async () => {
    const db = google("alice");
    await assertFails(setDoc(doc(db, "other/x"), { a: 1 }));
    await assertFails(getDoc(doc(db, "other/x")));
  });
});

describe("P13 membership", () => {
  beforeEach(async () => {
    await seed();
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, "households/alice/invites/i1"), {
        role: "secondary",
        createdBy: "alice",
        createdAt: Timestamp.now(),
        expiresAt: Timestamp.now(),
        usedBy: null,
        usedAt: null,
        revoked: false,
      });
      await setDoc(doc(db, "users/sam"), { householdId: "alice", role: "secondary", joinedAt: Timestamp.now() });
      await setDoc(doc(db, "households/alice/events/e1"), event());
    });
  });

  it("lets a primary list invites but not a secondary or non-member", async () => {
    await assertSucceeds(getDocs(collection(alice(), "households/alice/invites")));
    await assertFails(getDocs(collection(sam(), "households/alice/invites")));
    await assertFails(getDocs(collection(mallory(), "households/alice/invites")));
  });

  it("denies client writes to invites", async () => {
    await assertFails(setDoc(doc(alice(), "households/alice/invites/i2"), { role: "secondary" }));
    await assertFails(updateDoc(doc(alice(), "households/alice/invites/i1"), { revoked: true }));
  });

  it("lets a user read only their own users doc and never write it", async () => {
    await assertSucceeds(getDoc(doc(sam(), "users/sam")));
    await assertFails(getDoc(doc(google("olga"), "users/sam")));
    await assertFails(setDoc(doc(sam(), "users/sam"), { householdId: "alice", role: "primary", joinedAt: Timestamp.now() }));
    await assertFails(setDoc(doc(sam(), "users/new"), { householdId: "alice" }));
  });

  it("still denies a primary changing the members map", async () => {
    await assertFails(updateDoc(doc(alice(), "households/alice"), { "members.mallory": "secondary" }));
  });

  it("denies setting escalatedAt from a client", async () => {
    await assertFails(updateDoc(doc(alice(), "households/alice/events/e1"), { escalatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(sam(), "households/alice/events/e1"), { escalatedAt: serverTimestamp() }));
  });

  it("lets a secondary set their own ack", async () => {
    await assertSucceeds(
      updateDoc(doc(sam(), "households/alice/events/e1"), { ack: { by: "sam", at: serverTimestamp(), kind: "seen" } }),
    );
  });

  it("rejects creating a household with the legacy owner role", async () => {
    await assertFails(
      setDoc(doc(google("zed"), "households/zed"), { ...household("zed", false), members: { zed: "owner" } }),
    );
    await assertSucceeds(setDoc(doc(google("zed"), "households/zed"), household("zed", false)));
  });
});

describe("sounds", () => {
  beforeEach(seed);
  const sound = (extra: Record<string, unknown> = {}) => ({
    name: "Dog",
    path: "households/alice/sounds/s1",
    contentType: "audio/mpeg",
    size: 1000,
    createdAt: serverTimestamp(),
    createdBy: "alice",
    ...extra,
  });
  const ref = (who: ReturnType<typeof google>) => doc(who, "households/alice/sounds/s1");

  it("lets a primary create a valid sound doc", async () => {
    await assertSucceeds(setDoc(ref(alice()), sound()));
  });

  it("denies a secondary creating one", async () => {
    await assertFails(setDoc(ref(sam()), sound({ createdBy: "sam" })));
  });

  it("rejects oversize, bad type, wrong path and extra keys", async () => {
    await assertFails(setDoc(ref(alice()), sound({ size: 1048576 })));
    await assertFails(setDoc(ref(alice()), sound({ contentType: "image/png" })));
    await assertFails(setDoc(ref(alice()), sound({ path: "households/alice/sounds/other" })));
    await assertFails(setDoc(ref(alice()), sound({ extra: 1 })));
  });

  it("denies update, lets a primary delete", async () => {
    await assertSucceeds(setDoc(ref(alice()), sound()));
    await assertFails(updateDoc(ref(alice()), { name: "Cat" }));
    await assertSucceeds(deleteDoc(ref(alice())));
  });

  it("lets members read, not non-members", async () => {
    await assertSucceeds(setDoc(ref(alice()), sound()));
    await assertSucceeds(getDoc(ref(sam())));
    await assertFails(getDoc(ref(mallory())));
  });
});

describe("signInCodes (P54)", () => {
  it("is closed to every client", async () => {
    await assertFails(getDoc(doc(google("u1"), "signInCodes/x")));
    await assertFails(setDoc(doc(google("u1"), "signInCodes/x"), { uid: "u1", used: false }));
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), "signInCodes/x")));
  });
});
