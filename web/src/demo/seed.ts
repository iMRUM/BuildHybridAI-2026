// P14, P84: fills a guest's own household with the demo: eight demo cameras, the
// "cat on the counter → bark" rule, and timings that let every rule fire within minutes.
import { doc, getDoc, type Firestore } from "firebase/firestore";
import { updateSettings } from "../household/household";
import { createCustomRule, setBuiltinOverride } from "../rules/rulesRepo";
import { saveSource } from "../rules/sourcesRepo";
import { savePresence } from "../rules/presenceRepo";
import { DEMO_SOURCES } from "./catalog";
import type { Action, CustomRuleInput } from "../rules/model";

export const DEMO_CAT_RULE_ID = "demo-cat-counter";
/** Built-ins wait 5 to 30 min before firing again; a judge who missed one sees it again after 2. */
export const DEMO_COOLDOWN_SEC = 120;
/** The rules' minimum: the fire counts as unattended 30 s after the hub starts, not 120 s. */
export const DEMO_UNATTENDED_SEC = 30;
const DEMO_BUILTINS = ["unattended-fire", "person-fallen", "baby-crying"] as const;
/** Written last: its presence means the seed finished. */
const MARKER = "demo-living";
/**
 * Nobody is in the fire clip. Without a sighting on record, a room counts as attended for the
 * first unattended window after the hub starts (P05 start floor), so the first fire would be
 * "people present". Recording "last seen 10 min ago" makes the first fire "Unattended fire".
 */
export const DEMO_EMPTY_FOR_MS = 10 * 60_000;

const inFlight = new Map<string, Promise<void>>();

/** Idempotent: a finished seed is left alone, and a second call while one runs joins it. */
export function seedDemo(db: Firestore, hid: string): Promise<void> {
  const running = inFlight.get(hid);
  if (running) return running;
  const p = run(db, hid).finally(() => inFlight.delete(hid));
  inFlight.set(hid, p);
  return p;
}

const rule = (name: string, detect: string, id: string, severity: CustomRuleInput["severity"], actions: Action[]) => ({
  id,
  input: { name, modality: "visual", detect, sources: [id], severity, actions, cooldownSec: DEMO_COOLDOWN_SEC, confirmInCloud: false, enabled: true } satisfies CustomRuleInput,
});

/** P84: one rule per science/educational/environmental camera, each with the camera's id (spec "Scenarios"). */
export const DEMO_NEW_RULES = [
  rule("Lab bench boil-over or fire", "fire or liquid boiling over on the lab bench", "demo-lab", "critical", [{ type: "siren" }, { type: "push" }]),
  rule("Person collapsed in the classroom", "a person collapsed on the classroom floor", "demo-classroom", "critical", [{ type: "push" }]),
  rule("Smoke or flames on the hillside", "smoke or flames on the hillside", "demo-hillside", "critical", [{ type: "push" }]),
  rule("Creek flooding its banks", "water flooding over the creek banks", "demo-creek", "warning", [{ type: "push" }]),
] as const;
const NEW_IDS = new Set<string>(DEMO_NEW_RULES.map((r) => r.id));

const exists = async (db: Firestore, path: string) => (await getDoc(doc(db, path))).exists();

async function run(db: Firestore, hid: string): Promise<void> {
  const seeded = await exists(db, `households/${hid}/sources/${MARKER}`);
  if (!seeded) await seedOriginal(db, hid);
  // P84 cameras and rules: also added to a guest household seeded before them (each one once).
  for (const r of DEMO_NEW_RULES)
    if (!(await exists(db, `households/${hid}/rules/${r.id}`))) await createCustomRule(db, hid, r.input, r.id);
  const ordered = [...DEMO_SOURCES.filter((s) => s.id !== MARKER), ...DEMO_SOURCES.filter((s) => s.id === MARKER)];
  for (const { clip: _clip, scenario: _scenario, title: _title, ...source } of ordered) {
    if (seeded && (!NEW_IDS.has(source.id) || (await exists(db, `households/${hid}/sources/${source.id}`)))) continue;
    await saveSource(db, hid, source);
  }
}

async function seedOriginal(db: Firestore, hid: string): Promise<void> {
  await updateSettings(db, hid, { unattendedWindowSec: DEMO_UNATTENDED_SEC });
  for (const id of DEMO_BUILTINS) await setBuiltinOverride(db, hid, id, { cooldownSec: DEMO_COOLDOWN_SEC });
  const exists = (await getDoc(doc(db, `households/${hid}/rules/${DEMO_CAT_RULE_ID}`))).exists();
  if (!exists)
    await createCustomRule(
      db,
      hid,
      {
        name: "Cat on the kitchen counter",
        modality: "visual",
        detect: "a cat on the kitchen counter",
        sources: ["demo-counter"],
        severity: "info",
        actions: [{ type: "sound", sound: "bark", on: "detecting" }],
        cooldownSec: DEMO_COOLDOWN_SEC,
        confirmInCloud: false,
        enabled: true,
      },
      DEMO_CAT_RULE_ID,
    );
  const fireRoom = DEMO_SOURCES.find((d) => d.id === MARKER)!.room;
  await savePresence(db, hid, [{ room: fireRoom, lastPersonSeenAt: Date.now() - DEMO_EMPTY_FOR_MS, lastSourceId: null }]);
}
