import type { TileBadge } from "./verdict";

export type Where = "device" | "cloud";

const LABEL: Record<TileBadge, string> = {
  "on-device": "On this laptop",
  "cloud ✓": "Cloud confirmed",
  "cloud ✗": "Cloud said no",
  "cloud ?": "Cloud didn't answer",
  "cloud vision": "Checked in the cloud",
  "audio · cloud": "Sound checked in the cloud",
};

/** The badge's tooltip (P66): one plain sentence, never the raw badge code. */
const TITLE: Record<TileBadge, string> = {
  "on-device": "Checked by Gemini Nano on this laptop.",
  "cloud ✓": "The cloud confirmed what the laptop saw.",
  "cloud ✗": "The cloud checked and found no problem.",
  "cloud ?": "The cloud didn't answer, so the laptop's alert went out.",
  "cloud vision": "Checked in the cloud, because this Chrome has no Gemini Nano.",
  "audio · cloud": "This sound was checked in the cloud.",
};

/** Where a verdict was decided, in the words the tiles and timeline show (brief §6). */
export function whereBadge(b: TileBadge): { label: string; where: Where; title: string } {
  return { label: LABEL[b], where: b === "on-device" ? "device" : "cloud", title: TITLE[b] };
}
