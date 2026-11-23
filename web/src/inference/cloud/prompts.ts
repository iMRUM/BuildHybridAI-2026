// Cloud prompt registry. Each tuning round that changes wording adds a NEW version;
// never edit an old one, so harness results in the P06 Log stay reproducible.
// Remote Config `cloud_prompt_version` picks the active one (see config.ts).
import type { BuiltinRule, Rule } from "../../rules/model";
import type { AudioInput, VisualInput } from "./types";

export type CloudPrompt = {
  visual(input: VisualInput): string;
  audio(input: AudioInput): string;
  /** The audio reply starts with a "source" field (schema.ts audioSchema); per call for v7. Read it with audioSourceFor. */
  audioSource?: boolean | ((input: AudioInput) => boolean);
  /**
   * v8+: with a custom rule in the call, the audio call gets `describe` (built-in rules only, possibly none)
   * and fills "sounds"; a text-only call then gets `match` (custom rules only) with that description.
   */
  describeFirst?: { describe(input: AudioInput): string; match(input: AudioInput, sounds: string): string };
};

export const MAX_ALERT_CHARS = 140;
const UNATTENDED_PHRASE = "and no one is in the room";

const isFire = (r: Rule) => r.kind === "builtin" && (r as BuiltinRule).detectGroup === "fire";

const CONFIDENCE_LINE =
  '"confidence" is the probability (0 to 1) that the rule matches. Use a low value such as 0.05 when it clearly does not match, not a high one.';

function alertLine(room: string, unattended: boolean | null): string {
  const extra = unattended === true ? ` End it with "${UNATTENDED_PHRASE}".` : "";
  return (
    `"alertText": when it matches, one plain sentence (at most ${MAX_ALERT_CHARS} characters) a caregiver ` +
    `understands at a glance, naming the room "${room}" and what was seen or heard.${extra} When it does not match, use "".`
  );
}

const v1: CloudPrompt = {
  visual({ rule, frames, device, room, sourceName, unattended }) {
    const t0 = Math.min(...frames.map((f) => f.atMs));
    const offsets = [...frames]
      .sort((a, b) => a.atMs - b.atMs)
      .map((f, i) => `frame ${i + 1} at ${((f.atMs - t0) / 1000).toFixed(1)} s`)
      .join(", ");
    const lines = [
      `You verify alerts for a home-safety camera called "${sourceName}" in the room "${room}".`,
      `The attached images are ${frames.length} frames in time order: ${offsets}.`,
      "",
      `Rule: ${rule.detect}`,
    ];
    if (isFire(rule)) lines.push("Any open flame counts, including a candle. Steam, a lamp, a sunset or a red object is not fire.");
    if (rule.id === "person-fallen")
      lines.push(
        "Judge the whole sequence: a person lying on the floor and not getting up matches; someone bending down, kneeling to pick something up, sitting, or lying on a bed or sofa does not.",
      );
    if (device)
      lines.push(
        "",
        `A quick on-device check said: match=${device.match}, note "${device.note}". It may be wrong; decide from the frames.`,
      );
    lines.push(
      "",
      "Answer with JSON only:",
      '"match": true if the rule matches in these frames.',
      CONFIDENCE_LINE,
      alertLine(room, unattended),
      '"note": at most 15 words on what you saw that decided it.',
    );
    return lines.join("\n");
  },

  audio({ rules, clip, room, sourceName }) {
    return [
      `You verify alerts for a home-safety microphone called "${sourceName}" in the room "${room}".`,
      `The attached audio is about ${(clip.durationMs / 1000).toFixed(0)} seconds long.`,
      "",
      "For each rule below, decide whether the audio contains it:",
      ...rules.map((r) => `- ${r.id}: ${r.detect}`),
      "",
      'Answer with JSON only: {"results": [...]}, exactly one object per rule id above, each with:',
      '"ruleId": the rule id;',
      '"match": true if that sound is clearly present;',
      CONFIDENCE_LINE,
      alertLine(room, null),
      '"note": at most 15 words on what you heard.',
    ].join("\n");
  },
};

// v2 (2026-11-18 harness): v1 audio gave 0.98–0.99 false matches for microwave beeps and
// a kettle whistle (smoke alarm) and a cat meow (baby). It adds lookalike guidance per
// built-in audio rule and asks the model to name the sound source first. Visual is unchanged.
const AUDIO_LOOKALIKES: Readonly<Record<string, string>> = {
  "smoke-alarm":
    "A smoke or CO alarm is a piercing electronic beep (around 3 kHz) that repeats in a steady pattern and keeps going: three beeps, a pause, three beeps, or four quick beeps, a pause. " +
    "NOT an alarm: a microwave or oven timer (a few beeps that end), a kettle whistle (one continuous whistling tone, not separate beeps), a phone ringtone, a doorbell or a single low-battery chirp.",
  "baby-crying":
    "A baby cry is a human infant's voice: rhythmic wails or sobs with breaths between them. " +
    "NOT a baby: a cat meowing (short nasal 'meow' or 'mrow' calls), other animals, adults or children talking or laughing, singing, or music.",
  "glass-breaking": "NOT glass breaking: dishes being stacked, cutlery, a door closing or music.",
  "call-for-help": "NOT a call for help: normal talking, children playing, cheering, a TV or radio.",
};

function lookalikeAudio(input: AudioInput, extra: string[] = []): string {
    const { rules, clip, room, sourceName } = input;
    const hints = rules.flatMap((r) => (r.kind === "builtin" && AUDIO_LOOKALIKES[r.id] ? [`- ${r.id}: ${AUDIO_LOOKALIKES[r.id]}`] : []));
    return [
      `You verify alerts for a home-safety microphone called "${sourceName}" in the room "${room}".`,
      `The attached audio is about ${(clip.durationMs / 1000).toFixed(0)} seconds long.`,
      "First work out what is actually making each sound you hear (an appliance, an animal, a person, music). Only then decide the rules.",
      "",
      "For each rule below, decide whether the audio contains it:",
      ...rules.map((r) => `- ${r.id}: ${r.detect}`),
      ...(hints.length ? ["", "Easily confused sounds:", ...hints] : []),
      ...extra,
      "",
      'Answer with JSON only: {"results": [...]}, exactly one object per rule id above, each with:',
      '"ruleId": the rule id;',
      '"match": true only if that exact sound is clearly present;',
      CONFIDENCE_LINE,
      alertLine(room, null),
      '"note": at most 15 words naming the sound source you heard.',
    ].join("\n");
}

const v2: CloudPrompt = { visual: v1.visual, audio: (input) => lookalikeAudio(input) };

// v3 (2026-11-18 harness): flash-lite with v2 still matched microwave beeps and a kettle
// whistle as a smoke alarm at 0.99. Adds an explicit beep-pattern checklist.
const SMOKE_ALARM_CHECKLIST = [
  "",
  "Smoke-alarm beep pattern checklist (all must be true for smoke-alarm to match):",
  "1. The sound is separate beeps with silence between them, not one continuous or wavering tone (a whistle is continuous).",
  "2. The beeps are very loud and piercing, like a siren-pitched electronic shriek, not a soft appliance chime or bleep.",
  "3. The beeping keeps repeating in a regular pattern for most of the clip, rather than a few beeps that then stop.",
  "If any point fails, set match to false for smoke-alarm.",
];
const v3: CloudPrompt = {
  visual: v1.visual,
  audio: (input) => lookalikeAudio(input, input.rules.some((r) => r.id === "smoke-alarm") ? SMOKE_ALARM_CHECKLIST : []),
};

// v4 (2026-11-19 harness, P16): v2 on flash-lite dismissed a bottle smash as "a heavy object
// hitting the floor" and a wordless scream as "animal sound", and matched children squealing
// as a call for help. Built on v2 (not v3), adding what counts for the two P16 rules.
// Not the default: on flash-lite it lifted glass to P90/R90 but left help at R63 and dropped
// baby-crying recall from 100% to 75%.
const GLASS_COUNTS = [
  "",
  "glass-breaking also matches: a heavy object hitting the floor counts, as does a bottle, jar, plate or window smashing, or tinkling shards after an impact.",
  "Children squealing, cheering, talking or music do not count as glass-breaking.",
];
const HELP_COUNTS = [
  "",
  "call-for-help also matches: an adult screaming or yelling in pain or fear, even without words, counts, and so does someone calmly saying 'get help' or 'call an ambulance'.",
  "Children squealing or laughing while they play do not count, nor does cheering, a TV or a radio.",
];
const v4: CloudPrompt = {
  visual: v1.visual,
  audio: (input) =>
    lookalikeAudio(input, [
      ...(input.rules.some((r) => r.id === "glass-breaking") ? GLASS_COUNTS : []),
      ...(input.rules.some((r) => r.id === "call-for-help") ? HELP_COUNTS : []),
    ]),
};

// v5 (2026-11-21 quota-project harness, P32): v4's help guidance took flash-lite call-for-help
// to 100% precision (v2: 88%), but its glass guidance cut glass to P71/R67 (v2: P92/R80).
// v5 is v2 plus the help guidance only.
const v5: CloudPrompt = {
  visual: v1.visual,
  audio: (input) => lookalikeAudio(input, input.rules.some((r) => r.id === "call-for-help") ? HELP_COUNTS : []),
};

// v6 (2026-11-21, P46): v5 plus a "source" field the model fills before the verdicts (structured
// output, not more wording), as P32 suggested for the microwave/kettle smoke-alarm matches.
const SOURCE_FIRST = [
  "",
  'First fill "source": in a few words, what is making the sound (for example "microwave beeping", "adult shouting for help", "kettle whistling"). Then decide each rule from that source.',
];
const v6: CloudPrompt = {
  visual: v1.visual,
  audio: (input) =>
    lookalikeAudio(input, [...(input.rules.some((r) => r.id === "call-for-help") ? HELP_COUNTS : []), ...SOURCE_FIRST]),
  audioSource: true,
};

// v7 (2026-11-23, P69): P53's custom audio rules matched forest ambience and lookalike sources
// (a motorbike as a chainsaw, crickets or ducks as frogs). v5, plus guidance and a "source" field
// first, only when the call holds a custom rule: built-in-only calls are exactly v5.
export const CUSTOM_AUDIO_HEADER = (ids: string) => `The user wrote these rules themselves: ${ids}. For them:`;
export const CUSTOM_AUDIO_LINES = [
  "- Where the microphone is (the room or place) is not evidence. Sounds you would expect there do not count unless you actually hear them.",
  "- A different source that sounds similar is not a match: another engine or motor, a different animal, bird or insect, water, wind or rain. Match only when what you hear is exactly the source the rule describes.",
];
const CUSTOM_SOURCE_LINE =
  'First fill "source": every sound source you actually hear, a few words each. Then decide those rules from that list.';
const hasCustom = (input: AudioInput) => input.rules.some((r) => r.kind === "custom");
const v7: CloudPrompt = {
  visual: v1.visual,
  audio: (input) => {
    const ids = input.rules.filter((r) => r.kind === "custom").map((r) => r.id);
    return lookalikeAudio(input, [
      ...(input.rules.some((r) => r.id === "call-for-help") ? HELP_COUNTS : []),
      ...(ids.length ? ["", CUSTOM_AUDIO_HEADER(ids.join(", ")), ...CUSTOM_AUDIO_LINES, CUSTOM_SOURCE_LINE] : []),
    ]);
  },
  audioSource: hasCustom,
};

// v8 (2026-11-23, P69, after v7 missed): describe first. A model told the rule ("frogs calling") hears it in
// crickets or ducks, and wording did not stop that on flash-lite. With a custom rule in the call, the audio
// call never sees the custom rules: it lists the sound sources it hears ("sounds"), and a text-only call
// matches that list against the custom rules. Built-in rules in the same audio call are asked as in v5.
const SOUNDS_LINE =
  'Fill "sounds": every sound source you actually hear, a few words each, the loudest first (for example "ducks quacking, water splashing, wind"). ' +
  'Name the specific animal, bird, insect, engine or machine when you can tell; write "unclear animal call" or "unclear engine" when you cannot.';

function describeSounds(input: AudioInput): string {
  if (input.rules.length) return lookalikeAudio(input, [...(input.rules.some((r) => r.id === "call-for-help") ? HELP_COUNTS : []), "", SOUNDS_LINE]);
  // Custom rules only: no rule text and no room or source name, because neither is evidence of a sound.
  return [
    "You listen to a short audio clip from a home-safety microphone.",
    `The attached audio is about ${(input.clip.durationMs / 1000).toFixed(0)} seconds long.`,
    "",
    SOUNDS_LINE,
    "",
    'Answer with JSON only: {"sounds": "..."}.',
  ].join("\n");
}

function matchSounds(input: AudioInput, sounds: string): string {
  const { rules, room, sourceName } = input;
  return [
    `A home-safety microphone called "${sourceName}" in the room "${room}" recorded a clip.`,
    `A careful listener described the sound sources in it as: "${sounds}".`,
    "",
    "For each rule below, decide from that description alone whether the rule's sound is present:",
    ...rules.map((r) => `- ${r.id}: ${r.detect}`),
    "",
    "Match only when the description names the rule's own sound source. " +
      "A different source that sounds similar is not a match: another animal, bird or insect, another engine or machine, water, wind or rain. " +
      'An "unclear" source is not a match either.',
    "",
    'Answer with JSON only: {"results": [...]}, exactly one object per rule id above, each with:',
    '"ruleId": the rule id;',
    '"match": true only if the description names that exact sound source;',
    CONFIDENCE_LINE,
    alertLine(room, null),
    '"note": at most 15 words quoting the sound source from the description that decided it.',
  ].join("\n");
}

const v8: CloudPrompt = { visual: v1.visual, audio: v5.audio, describeFirst: { describe: describeSounds, match: matchSounds } };

/** Whether this audio call's schema asks for a "source" field first. */
export function audioSourceFor(prompt: CloudPrompt, input: AudioInput): boolean {
  return typeof prompt.audioSource === "function" ? prompt.audioSource(input) : prompt.audioSource === true;
}

export const CLOUD_PROMPTS: Readonly<Record<number, CloudPrompt>> = { 1: v1, 2: v2, 3: v3, 4: v4, 5: v5, 6: v6, 7: v7, 8: v8 };
/**
 * The version to use when Remote Config has none: the harness winner, not the newest.
 * 2026-11-18 (flash-lite): v2 scored best; v3 was no better on smoke alarms and worse on babies.
 * 2026-11-21 (flash-lite, P32): v5 beats v2 (help P100/R75 vs P88/R58; glass P100/R73 vs P92/R80).
 */
export const LATEST_PROMPT_VERSION = 5;
