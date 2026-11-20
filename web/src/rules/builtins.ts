// The 8 built-in rules (spec §5.2). Prompts are first drafts (promptVersion 1);
// P08 may override them from Remote Config key `builtin_prompts`.
// glass-breaking and call-for-help ship disabled: on gemini-3.5-flash-lite with cloud prompt v2 they
// missed the P16 harness recall bar (2026-11-19; see docs/queue/items/P16-*.md).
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
    modality: "visual",
    detect:
      "A cooking hob or stove that is switched on: an electric coil or cooking zone glowing red or orange, " +
      "a pan or pot on the hob visibly boiling, simmering or giving off steam, or the hob's display or indicator lights showing it is on. " +
      "A gas flame also counts. A cold, dark hob, or a kettle or cup steaming away from the hob, does not.",
    condition: "unattended",
    unattendedForSec: 600,
    yieldsTo: "fire",
    severity: "warning",
    actions: [push],
    cooldownSec: 1800,
    enabled: true,
  },
  {
    ...base,
    id: "smoke-alarm",
    name: "Smoke alarm beeping",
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
