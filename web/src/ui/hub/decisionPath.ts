import type { CloudSkipped, EventDoc, Rule } from "../../rules/model";

export type PathKind =
  | "device"
  | "pending"
  | "device-cloud-confirmed"
  | "dismissed"
  | "fail-open"
  | "skipped"
  | "cloud-audio"
  | "cloud-vision";

/** P62: why the cloud was not asked, in P58's words. */
const SKIPPED: Record<CloudSkipped, string> = { limit: "cloud limit reached", paused: "cloud AI paused" };

/** How an event was decided, in one line: the hybrid story per event. */
export function decisionPath(e: EventDoc, rule: Rule | undefined): { kind: PathKind; text: string } {
  if (!e.device) {
    return e.modality === "audio"
      ? { kind: "cloud-audio", text: "cloud (audio)" }
      : { kind: "cloud-vision", text: "cloud vision" };
  }
  if (e.status === "pending") return { kind: "pending", text: "on-device → checking in the cloud…" };
  if (e.status === "dismissed") return { kind: "dismissed", text: "on-device → cloud said no (false alarm avoided)" };
  if (e.cloud) return { kind: "device-cloud-confirmed", text: "on-device → cloud confirmed" };
  // P62: the daily cap or the owner's pause kept the cloud from being asked.
  if (e.cloudSkipped) return { kind: "skipped", text: `on-device → ${SKIPPED[e.cloudSkipped] ?? "cloud skipped"}, alert sent anyway` }; // P68: unknown value
  // P08 fails open: frames went to the cloud but no verdict came back.
  if (rule?.confirmInCloud) return { kind: "fail-open", text: "on-device → cloud didn't answer, alert sent anyway" };
  return { kind: "device", text: "on-device" };
}
