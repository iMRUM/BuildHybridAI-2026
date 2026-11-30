// @vitest-environment node
// P14: a guest's demo household is seeded under the real rules (Auth + Firestore emulators).
import { afterAll, describe, expect, it } from "vitest";
import { deleteApp, initializeApp } from "firebase/app";
import { connectAuthEmulator, getAuth, signInAnonymously, signOut } from "firebase/auth";
import { connectFirestoreEmulator, deleteField, doc, getDoc, getFirestore, serverTimestamp, terminate, updateDoc } from "firebase/firestore";
import { ensureHousehold } from "../src/household/household";
import { listRules } from "../src/rules/rulesRepo";
import { listSources } from "../src/rules/sourcesRepo";
import { loadPresence } from "../src/rules/presenceRepo";
import { PresenceTracker } from "../src/rules/presence";
import { DEMO_CAT_RULE_ID, DEMO_COOLDOWN_SEC, DEMO_UNATTENDED_SEC, applyDemoSelection, currentDemoSelection, seedDemo } from "../src/demo/seed";
import { DEFAULT_DEMO_SELECTION, OWN_CAMERA_ID } from "../src/demo/catalog";
import { authHost, firestoreHost } from "./emulatorHosts";

const app = initializeApp({ apiKey: "demo-key", projectId: "hearthguard-2026" }, "demo-seed-test");
const auth = getAuth(app);
const db = getFirestore(app);
connectAuthEmulator(auth, `http://${authHost().host}:${authHost().port}`, { disableWarnings: true });
connectFirestoreEmulator(db, firestoreHost().host, firestoreHost().port);

afterAll(async () => {
  await signOut(auth);
  await terminate(db);
  await deleteApp(app);
});

describe("seedDemo (emulators, real rules)", () => {
  it("gives a guest the showcase cameras (P125), the cat rule, short cooldowns and a 30 s unattended window", async () => {
    const { user } = await signInAnonymously(auth);
    await ensureHousehold(db, user);
    await seedDemo(db, user.uid);

    const sources = await listSources(db, user.uid);
    expect(sources.map((s) => s.id).sort()).toEqual(["demo-counter", "demo-waves", "demo-waves-calm"]);
    expect(sources.every((s) => s.kind === "file")).toBe(true);

    const rules = await listRules(db, user.uid);
    const cat = rules.find((r) => r.id === DEMO_CAT_RULE_ID);
    expect(cat).toMatchObject({
      kind: "custom",
      name: "Cat on the kitchen counter",
      modality: "visual",
      sources: ["demo-counter"],
      actions: [{ type: "sound", sound: "bark", on: "detecting" }],
      cooldownSec: 120,
      enabled: true,
    });
    for (const id of ["unattended-fire", "fire-attended", "person-fallen", "smoke-alarm", "baby-crying"])
      expect(rules.find((r) => r.id === id)?.cooldownSec).toBe(DEMO_COOLDOWN_SEC);

    const h = await getDoc(doc(db, `households/${user.uid}`));
    expect(h.data()?.settings?.unattendedWindowSec).toBe(DEMO_UNATTENDED_SEC);
  });

  it("records nobody in the fire's room for a while, so the first fire is unattended, not 'people present'", async () => {
    const { user } = await signInAnonymously(auth);
    await ensureHousehold(db, user);
    const before = Date.now();
    await seedDemo(db, user.uid);
    const docs = await loadPresence(db, user.uid);
    const living = docs.find((d) => d.room === "Living room");
    expect(living?.lastPersonSeenAt).toBeLessThanOrEqual(before - 5 * 60_000);
    // A hub that starts right now restores it, and the room is unattended from its first frame.
    const t = new PresenceTracker(Date.now());
    t.restore(docs);
    expect(t.isUnattended("Living room", Date.now(), DEMO_UNATTENDED_SEC)).toBe(true);
  });

  it("P91: a demo rule seeded before short labels gets its label on the next seed", async () => {
    const { user } = await signInAnonymously(auth);
    await ensureHousehold(db, user);
    await seedDemo(db, user.uid);
    await updateDoc(doc(db, `households/${user.uid}/rules/${DEMO_CAT_RULE_ID}`), { label: deleteField(), updatedAt: serverTimestamp() });
    expect((await listRules(db, user.uid)).find((r) => r.id === DEMO_CAT_RULE_ID)?.label).toBeUndefined();
    await seedDemo(db, user.uid);
    expect((await listRules(db, user.uid)).find((r) => r.id === DEMO_CAT_RULE_ID)?.label).toBe("Cat on counter");
  });

  it("can run twice at once and again later without errors or duplicates", async () => {
    const { user } = await signInAnonymously(auth);
    await ensureHousehold(db, user);
    await Promise.all([seedDemo(db, user.uid), seedDemo(db, user.uid)]);
    await seedDemo(db, user.uid);
    expect((await listSources(db, user.uid)).length).toBe(3);
    expect((await listRules(db, user.uid)).filter((r) => r.kind === "custom").length).toBe(2); // the cat and wave rules
  });

  it("P87: adds a contrast pair with one shared rule, then removes one camera and the other camera keeps the rule", async () => {
    const { user } = await signInAnonymously(auth);
    await ensureHousehold(db, user);
    await applyDemoSelection(db, user.uid, ["demo-waves", "demo-waves-calm", "demo-chainsaw"]);
    expect(await currentDemoSelection(db, user.uid)).toEqual(["demo-waves", "demo-waves-calm", "demo-chainsaw"]);
    let waves = (await listRules(db, user.uid)).find((r) => r.id === "demo-waves");
    expect(waves).toMatchObject({ kind: "custom", sources: ["demo-waves", "demo-waves-calm"], confirmInCloud: true });

    await applyDemoSelection(db, user.uid, ["demo-waves", "demo-living"]);
    expect((await listSources(db, user.uid)).map((s) => s.id).sort()).toEqual(["demo-living", "demo-waves"]);
    const rules = await listRules(db, user.uid);
    waves = rules.find((r) => r.id === "demo-waves");
    expect(waves).toMatchObject({ sources: ["demo-waves"] });
    expect(rules.find((r) => r.id === "demo-chainsaw")).toBeUndefined();

    await applyDemoSelection(db, user.uid, []);
    expect(await listSources(db, user.uid)).toEqual([]);
    expect((await listRules(db, user.uid)).filter((r) => r.kind === "custom")).toEqual([]);
  });

  it("P125: the real rules accept the guest's own camera, and unpicking it deletes it", async () => {
    const { user } = await signInAnonymously(auth);
    await ensureHousehold(db, user);
    await applyDemoSelection(db, user.uid, [...DEFAULT_DEMO_SELECTION, OWN_CAMERA_ID]);
    const own = (await listSources(db, user.uid)).find((s) => s.id === OWN_CAMERA_ID);
    expect(own).toMatchObject({ name: "Your camera", room: "Your room", kind: "local", modalities: ["video"] });
    expect(await currentDemoSelection(db, user.uid)).toEqual([...DEFAULT_DEMO_SELECTION, OWN_CAMERA_ID]);

    await applyDemoSelection(db, user.uid, DEFAULT_DEMO_SELECTION);
    expect((await listSources(db, user.uid)).map((s) => s.id)).not.toContain(OWN_CAMERA_ID);
  });
});
