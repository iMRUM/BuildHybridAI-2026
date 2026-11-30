// Plain-English rule writer (P37): one sentence → a custom-rule draft as JSON. Text only (spec §10.3).
// The model names rooms; the app maps them to camera/mic ids (web/src/ui/hub/rules/writeRule.ts).
import { Schema, type ObjectSchema } from "firebase/ai";
import { BUILTIN_SOUNDS, SEVERITIES, SOUND_TARGETS } from "../../rules/model";

export const MAX_SENTENCE_CHARS = 300;
const ACTION_TYPES = ["push", "sound", "siren", "escalate"] as const;

export function ruleWriterPrompt(sentence: string, rooms: string[]): string {
  const s = sentence.trim().slice(0, MAX_SENTENCE_CHARS);
  const roomList = rooms.length ? rooms.map((r) => `- ${r}`).join("\n") : "(no places set up yet)";
  return [
    "You turn one sentence from a person who watches a place they care about (a home, a beach, a field, a classroom…) into a rule for Hearthguard, a private AI camera with cameras and microphones.",
    `<sentence>${s}</sentence>`,
    `Places watched here (rooms or areas):\n${roomList}`,
    [
      "Fill these fields:",
      "- understood: true if the sentence describes something a camera could see or a microphone could hear at a watched place; false for anything else: random letters, questions, greetings and chit-chat, reminders ('remind me to…'), and things no camera or microphone there can sense (the weather forecast or the weather somewhere else, the stock market, emails, the news).",
      '- detect: what to watch or listen for, as a short phrase, e.g. "A cat on the table" or "A smoke alarm beeping". Leave out "tell me if" and similar.',
      '- label: 2 or 3 words naming what is watched for, e.g. "Cat on counter" or "Smoke alarm".',
      '- modality: "visual" for something a camera would see, "audio" for something a microphone would hear (barking, crying, alarms, glass breaking).',
      "- rooms: rooms from the list above that the sentence names or clearly implies (a sofa is usually in the living room, a stove in the kitchen). Use the exact names from the list. If the sentence names no place, use an empty list: the rule then covers every place.",
      `- severity: one of ${SEVERITIES.join(", ")}. Use info unless the sentence implies danger.`,
      `- actions: a list of what Hearthguard does when it happens. {"type":"push"} sends a phone alert; it is the default, used whenever the sentence asks for no other action. ` +
        `A sound action is a sound Hearthguard plays, never the sound it hears: "if the dog barks" listens for barking and pushes. ` +
        `{"type":"sound","sound":one of ${BUILTIN_SOUNDS.join(", ")},"on":one of ${SOUND_TARGETS.join(", ")}} plays a sound ("detecting" is the device that saw or heard it); use it when the sentence asks for a sound, e.g. "bark if…" means {"type":"sound","sound":"bark","on":"detecting"} and no push unless it also says tell me. ` +
        `{"type":"siren"} and {"type":"escalate"} only for emergencies the sentence describes. {"type":"escalate"} calls the owner's backup contacts: use it whenever the sentence asks to call, text or tell the backup contacts.`,
      "- cooldownSec: seconds before the rule can fire again; 30 (meaning the default for the severity) unless the sentence says how often, e.g. \"at most once an hour\" is 3600, \"not more than every 10 minutes\" is 600, \"once a day\" is 86400.",
    ].join("\n"),
    "Reply with JSON only.",
  ].join("\n\n");
}

/** JSON Schema for Nano's response constraint. */
export const RULE_DRAFT_JSON_SCHEMA = {
  type: "object",
  properties: {
    understood: { type: "boolean" },
    detect: { type: "string" },
    label: { type: "string" },
    modality: { type: "string", enum: ["visual", "audio"] },
    rooms: { type: "array", items: { type: "string" } },
    severity: { type: "string", enum: [...SEVERITIES] },
    actions: {
      type: "array",
      items: {
        type: "object",
        properties: {
          type: { type: "string", enum: [...ACTION_TYPES] },
          sound: { type: "string", enum: [...BUILTIN_SOUNDS] },
          on: { type: "string", enum: [...SOUND_TARGETS] },
        },
        required: ["type"],
      },
    },
    cooldownSec: { type: "integer", minimum: 0 },
  },
  required: ["understood", "detect", "modality", "rooms", "severity", "actions", "cooldownSec"],
} as const;

/** The same shape for the cloud model. */
export function ruleDraftCloudSchema(): ObjectSchema {
  return Schema.object({
    properties: {
      understood: Schema.boolean(),
      detect: Schema.string(),
      modality: Schema.enumString({ enum: ["visual", "audio"] }),
      rooms: Schema.array({ items: Schema.string() }),
      severity: Schema.enumString({ enum: [...SEVERITIES] }),
      actions: Schema.array({
        items: Schema.object({
          properties: {
            type: Schema.enumString({ enum: [...ACTION_TYPES] }),
            sound: Schema.enumString({ enum: [...BUILTIN_SOUNDS] }),
            on: Schema.enumString({ enum: [...SOUND_TARGETS] }),
          },
          optionalProperties: ["sound", "on"],
        }),
      }),
      cooldownSec: Schema.integer(),
      label: Schema.string(),
    },
    optionalProperties: ["label"],
  });
}
