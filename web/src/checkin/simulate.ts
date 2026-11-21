// `?debug=actions` only: a real fall event without lying still for 30 s, for testing the check-in (P34).
import { BUILTINS } from "../rules/builtins";
import type { EventInput, Source } from "../rules/model";
import type { CheckinDispatcher } from "./dispatch";
import { FALL_RULE_ID } from "./dispatch";

export type SimulateDeps = {
  createEvent: (input: EventInput) => Promise<string>;
  checkin: CheckinDispatcher;
  now?: () => number;
};

/** Writes a confirmed fall event (push + escalate, so Functions alert as for a real one) and runs its check-in. */
export async function simulateFall(source: Source, deps: SimulateDeps): Promise<string> {
  const rule = BUILTINS.find((b) => b.id === FALL_RULE_ID);
  if (!rule) throw new Error("person-fallen built-in missing");
  const at = (deps.now ?? Date.now)();
  const eventId = await deps.createEvent({
    ruleId: rule.id,
    ruleName: rule.name,
    ruleKind: "builtin",
    severity: rule.severity,
    modality: rule.modality,
    sourceId: source.id,
    sourceName: source.name,
    room: source.room,
    device: null,
    cloud: null,
    status: "confirmed",
    alertText: `Test fall in the ${source.room} (simulated from the hub).`,
    actions: rule.actions,
    unattended: null,
    snapshotPath: null,
    clipPath: null,
  });
  void deps.checkin.handle({ eventId, rule, source, at });
  return eventId;
}
