// The demo's cameras (P14, P84, P87): one card each in the camera picker. Bundled clips come from
// assets/demo/ ("name.mp4") or the curated P53 eval clips in assets/generated/P53/ ("p53/name.mp4"), served
// at /demo/ (web/vite/demoClips.ts); P84's generated clips come from Storage (clips.ts). Ids are fixed so a
// reload needs no binding, and the original eight keep theirs.
import type { CustomRuleInput, Source } from "../rules/model";
import { OWN_CAMERA_ID } from "../sources/ownCamera";
import { P53_CLIPS } from "./p53Clips";

export { OWN_CAMERA_ID };

/** P125: "showcase" leads the picker with the video's scenes (owner, 2026-11-30); the own camera joins it. */
export type DemoGroup = "showcase" | "home" | "sounds" | "outdoors";
export const DEMO_GROUPS: readonly { id: DemoGroup; label: string }[] = [
  { id: "showcase", label: "Start here" },
  { id: "home", label: "At home" },
  { id: "sounds", label: "Sounds" },
  { id: "outdoors", label: "Science & outdoors" },
];

/**
 * `scenario` keys the camera's generated clips in demo-clips/manifest.json (P84). `ruleGroup` names its custom
 * rule in DEMO_RULE_GROUPS (null: a built-in rule covers it). A contrast pair shares one rule; the calm card
 * shows the rule staying quiet.
 */
export type DemoSource = Source & {
  clips: readonly string[];
  scenario: string;
  title: string;
  group: DemoGroup;
  tag: string;
  ruleText: string;
  ruleGroup: string | null;
  calm?: boolean;
};

/** Built-ins wait 5 to 30 min before firing again; a judge who missed one sees it again after 2. */
export const DEMO_COOLDOWN_SEC = 120;

const video = ["video"] as const;
const audio = ["audio"] as const;
const cam = (s: Omit<DemoSource, "kind" | "modalities"> & { modalities?: readonly ("video" | "audio")[] }): DemoSource => ({
  kind: "file",
  ...s,
  modalities: [...(s.modalities ?? video)],
});

export const DEMO_SOURCES: readonly DemoSource[] = [
  cam({ id: "demo-waves", name: "Beach camera", room: "Beach", clips: P53_CLIPS.waves, scenario: "waves", title: "Dangerous waves", group: "showcase", tag: "Cloud-checked · custom rule", ruleText: "Alerts when big breaking waves surge up the beach", ruleGroup: "waves" }),
  cam({ id: "demo-waves-calm", name: "North beach camera", room: "North beach", clips: P53_CLIPS["waves-calm"], scenario: "waves-calm", title: "Calm waves", group: "showcase", tag: "Should stay quiet · cloud-checked", ruleText: "Same wave rule, gentle surf: no alert", ruleGroup: "waves", calm: true }),
  cam({ id: "demo-counter", name: "Kitchen camera", room: "Kitchen", clips: ["cat-counter-hold.mp4"], scenario: "cat", title: "Cat on the counter", group: "showcase", tag: "On-device · custom rule", ruleText: "Barks when the cat jumps on the kitchen counter", ruleGroup: "cat" }),
  cam({ id: "demo-living", name: "Living room camera", room: "Living room", clips: ["fire-unattended.mp4"], scenario: "fire", title: "Unattended fire", group: "home", tag: "Cloud-checked · escalates", ruleText: "Alerts when a fire burns with nobody in the room", ruleGroup: null }),
  cam({ id: "demo-den", name: "Den camera", room: "Den", clips: ["fire-attended.mp4"], scenario: "fire-attended", title: "Fire, someone there", group: "home", tag: "Cloud-checked · softer alert", ruleText: "A fire with people around gets a gentler heads-up", ruleGroup: null }),
  cam({ id: "demo-hallway", name: "Hallway camera", room: "Hallway", clips: ["fall-hold.mp4"], scenario: "fall", title: "Person fallen", group: "home", tag: "Cloud-checked · escalates", ruleText: "Alerts when someone falls and stays down", ruleGroup: null }),
  cam({ id: "demo-nursery", name: "Nursery mic", room: "Nursery", modalities: audio, clips: ["baby-crying.mp3"], scenario: "baby", title: "Baby crying", group: "sounds", tag: "Cloud-checked · audio", ruleText: "Alerts when the baby cries", ruleGroup: null }),
  cam({ id: "demo-smoke", name: "Landing mic", room: "Upstairs landing", modalities: audio, clips: ["smoke-alarm.mp3"], scenario: "smoke", title: "Smoke alarm", group: "sounds", tag: "Cloud-checked · audio", ruleText: "Alerts when a smoke alarm beeps", ruleGroup: null }),
  cam({ id: "demo-chainsaw", name: "Forest mic", room: "Forest", modalities: audio, clips: P53_CLIPS.chainsaw, scenario: "chainsaw", title: "Chainsaw in the forest", group: "sounds", tag: "Cloud-checked · audio, custom rule", ruleText: "Alerts when a chainsaw runs in the forest", ruleGroup: "chainsaw" }),
  cam({ id: "demo-lab", name: "Science lab camera", room: "Science lab", clips: [], scenario: "lab", title: "Lab bench", group: "outdoors", tag: "On-device · custom rule", ruleText: "Alerts on fire or a boil-over on the lab bench", ruleGroup: "lab" }),
  cam({ id: "demo-classroom", name: "Classroom camera", room: "Classroom", clips: [], scenario: "classroom", title: "Classroom", group: "outdoors", tag: "On-device · custom rule", ruleText: "Alerts when someone collapses in the classroom", ruleGroup: "classroom" }),
  cam({ id: "demo-hillside", name: "Hillside camera", room: "Hillside", clips: [], scenario: "hillside", title: "Hillside smoke", group: "outdoors", tag: "On-device · custom rule", ruleText: "Alerts on smoke or flames on the hillside", ruleGroup: "hillside" }),
  cam({ id: "demo-creek", name: "Creek camera", room: "Creek", clips: P53_CLIPS.creek, scenario: "creek", title: "Creek flooding", group: "outdoors", tag: "Cloud-checked · custom rule", ruleText: "Alerts when floodwater covers the road or the creek bursts its banks", ruleGroup: "creek" }),
];

/**
 * Cameras the picker no longer offers. A household that still has one loses it on its next apply.
 * demo-creek-calm (2026-11-29): the cloud flood check confirmed its calm clips on and off (n2-2, then n2-7),
 * and a calm card that alerts is worse than none (spec anti-goal). Evidence: docs/evidence/p87/recheck.md.
 */
export const RETIRED_DEMO_IDS: readonly string[] = ["demo-creek-calm"];

/** A new demo starts with the showcase selected (P125, owner: waves, calm waves, cat; was P87's four home cameras). */
export const DEFAULT_DEMO_SELECTION: readonly string[] = DEMO_SOURCES.filter((s) => s.group === "showcase").map((s) => s.id);

/** P125: the Firestore doc for the guest's own camera: live, local, video only (its device id stays on this browser). */
export function ownCameraDoc(): Source {
  return { id: OWN_CAMERA_ID, name: "Your camera", room: "Your room", kind: "local", modalities: ["video"] };
}

type RuleSpec = { id: string; input: Omit<CustomRuleInput, "sources"> };
const rule = (id: string, name: string, label: string, detect: string, severity: CustomRuleInput["severity"], actions: CustomRuleInput["actions"], extra: Partial<CustomRuleInput> = {}): RuleSpec => ({
  id,
  input: { name, label, modality: "visual", detect, severity, actions, cooldownSec: DEMO_COOLDOWN_SEC, confirmInCloud: false, enabled: true, ...extra },
});
const push = [{ type: "push" }] as CustomRuleInput["actions"];

/** The demo's custom rules, keyed by DemoSource.ruleGroup. `sources` is set at seeding to the selected cameras. */
export const DEMO_RULE_GROUPS: Record<string, RuleSpec> = {
  cat: rule("demo-cat-counter", "Cat on the kitchen counter", "Cat on counter", "a cat on the kitchen counter", "info", [{ type: "sound", sound: "bark", on: "detecting" }]),
  lab: rule("demo-lab", "Lab bench boil-over or fire", "Lab boil-over", "fire or liquid boiling over on the lab bench", "critical", [{ type: "siren" }, { type: "push" }]),
  // P92: Nano read "on the classroom floor" as "not a classroom floor" (3 of 15 frames); this wording matched 28-29 of 30.
  // Word for word the harness rule classroom-collapsed (tools/harness/clips/custom-rules.json). Runs: docs/evidence/runs/2026-11-30-p92-*.
  classroom: rule("demo-classroom", "Person collapsed in the classroom", "Person collapsed", "A person has collapsed and is lying on the floor", "critical", push),
  hillside: rule("demo-hillside", "Smoke or flames on the hillside", "Hillside smoke", "smoke or flames on the hillside", "critical", push),
  // P53's rule text word for word (tools/harness/clips/custom-rules.json), so its verdicts hold for the demo.
  creek: rule("demo-creek", "Creek flooding", "Creek flooding", "Water has flooded the road, or the river has burst its banks", "warning", push, { confirmInCloud: true }),
  waves: rule("demo-waves", "Dangerous waves", "Dangerous waves", "The waves near the beach are big and dangerous: high breaking waves, heavy whitewater or surf surging far up the beach", "warning", push, { confirmInCloud: true }),
  chainsaw: rule("demo-chainsaw", "Chainsaw in the forest", "Chainsaw", "A chainsaw is running in the forest", "warning", push, { modality: "audio" }),
};

/** Paths under /demo/ that the build serves (assets/demo/ or, with a p53/ prefix, assets/generated/P53/). */
export const DEMO_CLIPS: readonly string[] = [...new Set(DEMO_SOURCES.flatMap((s) => s.clips))];

/** The Firestore source doc for a demo camera (the card's display fields stay in the catalog). */
export function demoSourceDoc({ id, name, room, kind, modalities }: DemoSource): Source {
  return { id, name, room, kind, modalities };
}

export function isDemoSource(sourceId: string): boolean {
  return DEMO_SOURCES.some((d) => d.id === sourceId);
}

/** A camera the demo picker adds and removes: a clip camera, a retired one, or the guest's own camera (P125). */
export function isDemoManaged(sourceId: string): boolean {
  return isDemoSource(sourceId) || RETIRED_DEMO_IDS.includes(sourceId) || sourceId === OWN_CAMERA_ID;
}

/** A demo camera's bundled clip URLs, in order (empty: another source, or generated clips only). */
export function bundledClipUrls(sourceId: string): string[] {
  return (DEMO_SOURCES.find((d) => d.id === sourceId)?.clips ?? []).map((c) => `/demo/${c}`);
}
