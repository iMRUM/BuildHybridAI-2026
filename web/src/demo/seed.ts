// P14, P84, P87: fills a guest's own household with the demo cameras the guest picked, their custom rules,
// and timings that let every rule fire within minutes. Only the picked cameras exist, so none runs hidden.
import { doc, getDoc, type Firestore } from "firebase/firestore";
import { updateSettings } from "../household/household";
import { createCustomRule, deleteCustomRule, setBuiltinOverride, updateCustomRule } from "../rules/rulesRepo";
import { deleteSource, listSources, saveSource } from "../rules/sourcesRepo";
import { savePresence } from "../rules/presenceRepo";
import { DEFAULT_DEMO_SELECTION, DEMO_COOLDOWN_SEC, DEMO_RULE_GROUPS, DEMO_SOURCES, RETIRED_DEMO_IDS, demoSourceDoc, isDemoSource } from "./catalog";

export { DEMO_COOLDOWN_SEC };
export const DEMO_CAT_RULE_ID = DEMO_RULE_GROUPS.cat.id;
/** The rules' minimum: the fire counts as unattended 30 s after the hub starts, not 120 s. */
export const DEMO_UNATTENDED_SEC = 30;
/** Built-ins the demo shows, with the demo cooldown. Written in this order; the last one marks the first run done. */
const DEMO_BUILTINS = ["unattended-fire", "fire-attended", "person-fallen", "smoke-alarm", "baby-crying"] as const;
/** P14/P84 households already have this one: their first-run part is done. */
const FIRST_RUN_MARKER = "baby-crying";
/**
 * Nobody is in the fire clip. Without a sighting on record, a room counts as attended for the
 * first unattended window after the hub starts (P05 start floor), so the first fire would be
 * "people present". Recording "last seen 10 min ago" makes the first fire "Unattended fire".
 */
export const DEMO_EMPTY_FOR_MS = 10 * 60_000;
const FIRE_ROOM = DEMO_SOURCES.find((d) => d.id === "demo-living")!.room;

/**
 * Seeded rule text that a household gets rewritten with the catalog's full spec, by rule id.
 * demo-creek: P84 seeded this text with no cloud check; P87's curated clips were judged against P53's.
 * demo-classroom: P92, Nano answered "not a classroom floor" to this text on clear falls.
 */
const STALE_DETECT: Record<string, string> = {
  "demo-creek": "water flooding over the creek banks",
  "demo-classroom": "a person collapsed on the classroom floor",
};
const isStale = (id: string, detect: unknown) => Object.hasOwn(STALE_DETECT, id) && detect === STALE_DETECT[id];

const inFlight = new Map<string, Promise<void>>();
const exists = async (db: Firestore, path: string) => (await getDoc(doc(db, path))).exists();

/**
 * Makes the household's demo cameras exactly `ids` (catalog ids; others ignored): adds the missing ones and
 * their rules, removes the unpicked ones and their rules, and shares one rule across a contrast pair. Cameras
 * the guest added themselves are never touched. A second call while one runs for the household joins it.
 */
export function applyDemoSelection(db: Firestore, hid: string, ids: readonly string[]): Promise<void> {
  const running = inFlight.get(hid);
  if (running) return running;
  const p = run(db, hid, new Set(ids)).finally(() => inFlight.delete(hid));
  inFlight.set(hid, p);
  return p;
}

/** The default selection (P14's entry points and the empty hub's recovery). */
export function seedDemo(db: Firestore, hid: string): Promise<void> {
  return applyDemoSelection(db, hid, DEFAULT_DEMO_SELECTION);
}

/** The household's demo cameras in catalog order, or null when no demo was ever seeded there. */
export async function currentDemoSelection(db: Firestore, hid: string): Promise<string[] | null> {
  if (!(await exists(db, `households/${hid}/rules/${FIRST_RUN_MARKER}`))) return null;
  const have = new Set((await listSources(db, hid)).map((s) => s.id));
  return DEMO_SOURCES.filter((s) => have.has(s.id)).map((s) => s.id);
}

async function run(db: Firestore, hid: string, picked: Set<string>): Promise<void> {
  if (await exists(db, `households/${hid}/rules/${FIRST_RUN_MARKER}`)) {
    // P14/P84 households predate the den and smoke cards' cooldowns.
    for (const id of DEMO_BUILTINS)
      if (!(await exists(db, `households/${hid}/rules/${id}`))) await setBuiltinOverride(db, hid, id, { cooldownSec: DEMO_COOLDOWN_SEC });
  } else {
    await firstRun(db, hid);
  }
  const have = new Set((await listSources(db, hid)).map((s) => s.id).filter((id) => isDemoSource(id) || RETIRED_DEMO_IDS.includes(id)));
  const selected = DEMO_SOURCES.filter((s) => picked.has(s.id));

  /**
   * P91 final review: a short label is a nicety. If the deployed Firestore rules predate it (hosting can
   * reach master before the rules deploy), write the rest without it rather than stop the demo.
   */
  const labelOptional = async <T extends { label?: string }>(data: T, write: (d: T) => Promise<unknown>) => {
    try {
      await write(data);
    } catch (e) {
      if (data.label === undefined) throw e;
      console.warn("demo seed: label rejected, writing without it:", e);
      const { label: _label, ...rest } = data;
      await write(rest as T);
    }
  };
  // Rules for the picked groups first, so a camera never runs a moment without its rule.
  for (const [group, spec] of Object.entries(DEMO_RULE_GROUPS)) {
    const sources = selected.filter((s) => s.ruleGroup === group).map((s) => s.id);
    const snap = await getDoc(doc(db, `households/${hid}/rules/${spec.id}`));
    if (!sources.length) continue;
    if (!snap.exists()) await labelOptional({ ...spec.input, sources }, (input) => createCustomRule(db, hid, input, spec.id));
    else if (isStale(spec.id, snap.data()?.detect)) await labelOptional({ ...spec.input, sources }, (patch) => updateCustomRule(db, hid, spec.id, patch));
    // P91: rules seeded before short labels pick theirs up here.
    else await labelOptional({ sources, label: spec.input.label }, (patch) => updateCustomRule(db, hid, spec.id, patch));
  }
  for (const s of selected) if (!have.has(s.id)) await saveSource(db, hid, demoSourceDoc(s));
  for (const id of have) if (!picked.has(id)) await deleteSource(db, hid, id);
  for (const [group, spec] of Object.entries(DEMO_RULE_GROUPS)) {
    if (selected.some((s) => s.ruleGroup === group)) continue;
    if (await exists(db, `households/${hid}/rules/${spec.id}`)) await deleteCustomRule(db, hid, spec.id);
  }
}

async function firstRun(db: Firestore, hid: string): Promise<void> {
  await updateSettings(db, hid, { unattendedWindowSec: DEMO_UNATTENDED_SEC });
  await savePresence(db, hid, [{ room: FIRE_ROOM, lastPersonSeenAt: Date.now() - DEMO_EMPTY_FOR_MS, lastSourceId: null }]);
  for (const id of DEMO_BUILTINS) await setBuiltinOverride(db, hid, id, { cooldownSec: DEMO_COOLDOWN_SEC });
}
