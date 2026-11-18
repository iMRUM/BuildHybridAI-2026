// Cloud prompt registry. Each tuning round that changes wording adds a NEW version;
// never edit an old one, so harness results in the P06 Log stay reproducible.
// Remote Config `cloud_prompt_version` picks the active one (see config.ts).
import type { BuiltinRule, Rule } from "../../rules/model";
import type { AudioInput, VisualInput } from "./types";

export type CloudPrompt = { visual(input: VisualInput): string; audio(input: AudioInput): string };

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

export const CLOUD_PROMPTS: Readonly<Record<number, CloudPrompt>> = { 1: v1 };
export const LATEST_PROMPT_VERSION = 1;
