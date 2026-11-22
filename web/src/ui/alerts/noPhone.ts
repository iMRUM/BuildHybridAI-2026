import type { EventDoc } from "../../rules/model";

/** P61: the primary push for this event reached no phone (no main contact had alerts turned on). */
export function reachedNoPhone(ev: Pick<EventDoc, "notifyResult">): boolean {
  return ev.notifyResult === "no-devices";
}
