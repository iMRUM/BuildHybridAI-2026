// P14, P84, P87: fills a guest's own household with the demo cameras the guest picked, their custom rules,
// and timings that let every rule fire within minutes. Only the picked cameras exist, so none runs hidden.
import { doc, getDoc, type Firestore } from "firebase/firestore";
import { updateSettings } from "../household/household";
import { createCustomRule, deleteCustomRule, setBuiltinOverride, updateCustomRule } from "../rules/rulesRepo";
import { deleteSource, listSources, saveSource } from "../rules/sourcesRepo";
import { savePresence } from "../rules/presenceRepo";
import { removeBinding } from "../sources/bindings";
import { DEFAULT_DEMO_SELECTION, DEMO_COOLDOWN_SEC, DEMO_RULE_GROUPS, DEMO_SOURCES, OWN_CAMERA_ID, demoSourceDoc, isDemoManaged, ownCameraDoc } from "./catalog";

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

/** Per household: the running apply, its ids, and at most one queued follow-up (P93). */
type Flight = { running: Promise<void>; key: string; next?: { ids: readonly string[]; promise: Promise<void> } };
const inFlight = new Map<string, Flight>();
const keyOf = (ids: readonly string[]) => [...new Set(ids)].sort().join(",");
const exists = async (db: Firestore, path: string) => (await getDoc(doc(db, path))).exists();

/**
 * Makes the household's demo cameras exactly `ids` (catalog ids; others ignored): adds the missing ones and
 * their rules, removes the unpicked ones and their rules, and shares one rule across a contrast pair. Cameras
 * the guest added themselves are never touched. A second call with the same pick while one runs joins it; a
 * different pick runs once the current one ends, and only the latest such pick runs (P93).
 */
export function applyDemoSelection(db: Firestore, hid: string, ids: readonly string[]): Promise<void> {
  const flight = inFlight.get(hid);
  if (!flight) return start(db, hid, ids);
  if (!flight.next && flight.key === keyOf(ids)) return flight.running;
  if (flight.next) {
    flight.next.ids = ids; // the latest pick wins; callers of a skipped one wait for it
    return flight.next.promise;
  }
  const next: NonNullable<Flight["next"]> = { ids, promise: Promise.resolve() };
  next.promise = flight.running.then(
    () => undefined,
    () => undefined,
  ).then(() => start(db, hid, next.ids));
  flight.next = next;
  return next.promise;
}

/** Runs one apply as the household's running flight; a queued follow-up takes over when it settles. */
function start(db: Firestore, hid: string, ids: readonly string[]): Promise<void> {
  const flight: Flight = { running: Promise.resolve(), key: keyOf(ids) };
  flight.running = run(db, hid, new Set(ids)).finally(() => {
    if (inFlight.get(hid) === flight && !flight.next) inFlight.delete(hid);
  });
  inFlight.set(hid, flight);
  return flight.running;
}

/** The default selection (P14's entry points and the empty hub's recovery). */
export function seedDemo(db: Firestore, hid: string): Promise<void> {
  return applyDemoSelection(db, hid, DEFAULT_DEMO_SELECTION);
}

/** The household's demo cameras in catalog order, or null when no demo was ever seeded there. */
export async function currentDemoSelection(db: Firestore, hid: string): Promise<string[] | null> {
  if (!(await exists(db, `households/${hid}/rules/${FIRST_RUN_MARKER}`))) return null;
  const have = new Set((await listSources(db, hid)).map((s) => s.id));
  const clips = DEMO_SOURCES.filter((s) => have.has(s.id)).map((s) => s.id);
  return have.has(OWN_CAMERA_ID) ? [...clips, OWN_CAMERA_ID] : clips;
}

async function run(db: Firestore, hid: string, picked: Set<string>): Promise<void> {
  if (await exists(db, `households/${hid}/rules/${FIRST_RUN_MARKER}`)) {
    // P14/P84 households predate the den and smoke cards' cooldowns.
    await all(DEMO_BUILTINS, async (id) => {
      if (!(await exists(db, `households/${hid}/rules/${id}`))) await setBuiltinOverride(db, hid, id, { cooldownSec: DEMO_COOLDOWN_SEC });
    });
  } else {
    await firstRun(db, hid);
  }
  const have = new Set((await listSources(db, hid)).map((s) => s.id).filter(isDemoManaged));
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
  // P93: each phase sends its writes together; the phases keep their order.
  // Rules for the picked groups first, so a camera never runs a moment without its rule.
  await all(Object.entries(DEMO_RULE_GROUPS), async ([group, spec]) => {
    const picked = selected.filter((s) => s.ruleGroup === group).map((s) => s.id);
    if (!picked.length) return;
    const snap = await getDoc(doc(db, `households/${hid}/rules/${spec.id}`));
    const sources = ruleSources(snap.exists() ? snap.data()?.sources : undefined, picked);
    if (!snap.exists()) await labelOptional({ ...spec.input, sources }, (input) => createCustomRule(db, hid, input, spec.id));
    else if (isStale(spec.id, snap.data()?.detect)) await labelOptional({ ...spec.input, sources }, (patch) => updateCustomRule(db, hid, spec.id, patch));
    // P91: rules seeded before short labels pick theirs up here.
    else await labelOptional({ sources, label: spec.input.label }, (patch) => updateCustomRule(db, hid, spec.id, patch));
  });
  // P125: the guest's own camera rides with the clip cameras; its device id is on this browser (the picker saved it).
  const docs = [...selected.map(demoSourceDoc), ...(picked.has(OWN_CAMERA_ID) ? [ownCameraDoc()] : [])];
  await all(docs, async (d) => {
    if (!have.has(d.id)) await saveSource(db, hid, d);
  });
  await all([...have].filter((id) => !picked.has(id)), async (id) => {
    await deleteSource(db, hid, id);
    if (id === OWN_CAMERA_ID) removeBinding(id);
  });
  await all(Object.entries(DEMO_RULE_GROUPS), async ([group, spec]) => {
    if (selected.some((s) => s.ruleGroup === group)) return;
    const snap = await getDoc(doc(db, `households/${hid}/rules/${spec.id}`));
    if (!snap.exists()) return;
    // P93: a rule the guest also put their own cameras on stays, watching only theirs.
    const sources = ruleSources(snap.data()?.sources, []);
    if (sources === "all") return;
    if (sources.length) await updateCustomRule(db, hid, spec.id, { sources });
    else await deleteCustomRule(db, hid, spec.id);
  });
}

/**
 * Runs `f` on every item at once and waits until every write has stopped, then throws the first failure.
 * P93 final review: settling on the first failure would let a queued apply start while sibling writes still land.
 */
async function all<T>(items: Iterable<T>, f: (item: T) => Promise<unknown>): Promise<void> {
  await settleAll([...items].map(f));
}

async function settleAll(writes: Promise<unknown>[]): Promise<void> {
  const failed = (await Promise.allSettled(writes)).find((r): r is PromiseRejectedResult => r.status === "rejected");
  if (failed) throw failed.reason;
}

/** Not a demo camera (current or retired): one the guest added themselves. */
/** The security rules' cap on a rule's source list. */
const MAX_RULE_SOURCES = 12;
const isGuestSource = (id: string) => !isDemoManaged(id);

/**
 * P93: a demo rule's sources: the guest's own cameras already on it, then the picked demo cameras of its group.
 * A rule the guest set to every camera stays "all".
 */
function ruleSources(existing: unknown, picked: string[]): string[] | "all" {
  if (existing === "all") return "all";
  const own = Array.isArray(existing) ? existing.filter((id): id is string => typeof id === "string" && isGuestSource(id)) : [];
  // A rule watches at most 12 cameras (firestore.rules): the picked demo cameras keep their place.
  return [...own.slice(0, Math.max(0, MAX_RULE_SOURCES - picked.length)), ...picked];
}

async function firstRun(db: Firestore, hid: string): Promise<void> {
  // P93: everything at once, then the marker, so a seed cut off here runs its first-run part again (P82).
  await settleAll([
    updateSettings(db, hid, { unattendedWindowSec: DEMO_UNATTENDED_SEC }),
    savePresence(db, hid, [{ room: FIRE_ROOM, lastPersonSeenAt: Date.now() - DEMO_EMPTY_FOR_MS, lastSourceId: null }]),
    ...DEMO_BUILTINS.filter((id) => id !== FIRST_RUN_MARKER).map((id) => setBuiltinOverride(db, hid, id, { cooldownSec: DEMO_COOLDOWN_SEC })),
  ]);
  await setBuiltinOverride(db, hid, FIRST_RUN_MARKER, { cooldownSec: DEMO_COOLDOWN_SEC });
}
