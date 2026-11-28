// P14: fills a guest's own household with the demo: four bundled-clip cameras, the
// "cat on the counter → bark" rule, and timings that let every rule fire within minutes.
import { doc, getDoc, type Firestore } from "firebase/firestore";
import { updateSettings } from "../household/household";
import { createCustomRule, setBuiltinOverride } from "../rules/rulesRepo";
import { saveSource } from "../rules/sourcesRepo";
import { savePresence } from "../rules/presenceRepo";
import { DEMO_SOURCES } from "./catalog";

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

async function run(db: Firestore, hid: string): Promise<void> {
  if ((await getDoc(doc(db, `households/${hid}/sources/${MARKER}`))).exists()) return;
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
  const ordered = [...DEMO_SOURCES.filter((s) => s.id !== MARKER), ...DEMO_SOURCES.filter((s) => s.id === MARKER)];
  for (const { clip: _clip, ...source } of ordered) await saveSource(db, hid, source);
}
