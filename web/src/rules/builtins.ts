// The 8 built-in rules (spec §5.2). Prompts are first drafts (promptVersion 1);
// P08 may override them from Remote Config key `builtin_prompts`.
// glass-breaking and call-for-help ship disabled: on gemini-3.5-flash-lite with cloud prompt v2 they
// missed the P16 harness recall bar (2026-11-19; see docs/queue/items/P16-*.md).
// stove-left-on ships disabled: its on-device check missed the precision bar (56% vs 0.8; Nano calls
// cold, lit hobs "on"), though the cloud check scored 100/100 (2026-11-20; see docs/queue/items/P31-*.md).
import type { Action, BuiltinRule } from "./model";

const push: Action = { type: "push" };
const siren: Action = { type: "siren" };
const escalate: Action = { type: "escalate" };

/** Shared by both fire rules: the router asks one fire question per frame. */
export const FIRE_DETECT =
  "Any fire or smoke: an open flame of any size, including a candle, a lighter, a gas burner or a fireplace; " +
  "burning objects or glowing embers; or smoke or haze rising or filling part of the room.";

const base = { kind: "builtin", promptVersion: 1, sources: "all", confirmInCloud: true } as const;

export const BUILTINS: readonly BuiltinRule[] = [
  {
    ...base,
    id: "unattended-fire",
    name: "Unattended fire",
    label: "Unattended fire",
    modality: "visual",
    detect: FIRE_DETECT,
    detectGroup: "fire",
    condition: "unattended",
    severity: "critical",
    actions: [push, siren, escalate],
    cooldownSec: 300,
    enabled: true,
  },
  {
    ...base,
    id: "fire-attended",
    name: "Fire or smoke (people present)",
    label: "Fire, people present",
    modality: "visual",
    detect: FIRE_DETECT,
    detectGroup: "fire",
    condition: "attended",
    severity: "warning",
    actions: [push],
    cooldownSec: 900,
    enabled: true,
  },
  {
    ...base,
    id: "person-fallen",
    name: "Person fallen",
    label: "Person fallen",
    modality: "visual",
    detect:
      "A person lying on the floor or ground, or collapsed or slumped in an unusual position. " +
      "A person lying on a bed or sofa, or sitting on a chair, does not count.",
    stillForSec: 30,
    severity: "critical",
    actions: [push, escalate],
    cooldownSec: 300,
    enabled: true,
  },
  {
    ...base,
    id: "stove-left-on",
    name: "Stove left on",
    label: "Stove left on",
    modality: "visual",
    detect:
      "A cooking hob that is visibly switched on right now. Say yes only if you can see at least one of these: " +
      "a coil or cooking zone glowing red or orange; liquid in a pot or pan on the hob bubbling, or steam rising from it; " +
      "a gas flame; or lit numbers or lights on the hob's own controls. " +
      "Just seeing a stove, hob, oven, pot or kettle is not enough: with no glow, steam, bubbles or flame it is off, so say no. " +
      "Room lights, under-cabinet lights, reflections on metal, or a red or orange object are not a glow. " +
      "A kettle or cup steaming away from the hob, or an oven clock, does not count.",
    condition: "unattended",
    unattendedForSec: 600,
    yieldsTo: "fire",
    severity: "warning",
    actions: [push],
    cooldownSec: 1800,
    enabled: false,
  },
  {
    ...base,
    id: "smoke-alarm",
    name: "Smoke alarm beeping",
    label: "Smoke alarm",
    modality: "audio",
    detect:
      "A smoke or carbon-monoxide alarm sounding: a loud, repeating, high-pitched beep or chirp pattern " +
      "(for example three beeps, a pause, then three beeps).",
    severity: "critical",
    actions: [push],
    cooldownSec: 300,
    enabled: true,
  },
  {
    ...base,
    id: "baby-crying",
    name: "Baby crying",
    label: "Baby crying",
    modality: "audio",
    detect: "A baby or young child crying, wailing or screaming.",
    severity: "warning",
    actions: [push],
    cooldownSec: 300,
    enabled: true,
  },
  {
    ...base,
    id: "glass-breaking",
    name: "Glass breaking or loud crash",
    label: "Glass breaking",
    modality: "audio",
    detect: "Glass shattering, or a sudden loud crash of something heavy falling or breaking.",
    severity: "warning",
    actions: [push],
    cooldownSec: 120,
    enabled: false,
  },
  {
    ...base,
    id: "call-for-help",
    name: "Someone calling for help",
    label: "Call for help",
    modality: "audio",
    detect:
      "A person calling for help: shouting 'help', screaming in distress, or calling out urgently as if hurt or in danger.",
    severity: "critical",
    actions: [push, escalate],
    cooldownSec: 120,
    enabled: false,
  },
];

export const BUILTIN_IDS: readonly string[] = BUILTINS.map((b) => b.id);

export function isBuiltinId(id: string): boolean {
  return BUILTIN_IDS.includes(id);
}
