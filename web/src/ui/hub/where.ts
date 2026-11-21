import type { TileBadge } from "./verdict";

export type Where = "device" | "cloud";

const LABEL: Record<TileBadge, string> = {
  "on-device": "On this laptop",
  "cloud ✓": "Cloud confirmed",
  "cloud ✗": "Cloud said no",
  "cloud ?": "Cloud didn't answer",
  "cloud vision": "Cloud vision",
  "audio · cloud": "Sound checked in the cloud",
};

/** Where a verdict was decided, in the words the tiles and timeline show (brief §6). */
export function whereBadge(b: TileBadge): { label: string; where: Where } {
  return { label: LABEL[b], where: b === "on-device" ? "device" : "cloud" };
}
