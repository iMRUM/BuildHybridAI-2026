// The hub starts a voice check-in on the device that saw a confirmed fall (P34).
import type { PhoneTarget } from "../actions/runner";
import type { ConfirmedEvent } from "../inference/router/router";
import { CHECKIN_OUTCOMES, type CheckinOutcome, type CheckinResult } from "../rules/model";
import { oneLine } from "./session";

export const FALL_RULE_ID = "person-fallen";
/** A phone's check-in: connect, speak, listen 15 s, reply. Longer than the session's own cap. */
export const NODE_TIMEOUT_MS = 40_000;
const MUTE_TAIL_MS = 2_000;

export type CheckinDispatcherDeps = {
  /** Runs a check-in on this (the hub's) device. */
  run: () => Promise<CheckinResult>;
  phones: () => PhoneTarget[];
  hubSourceIds: () => string[];
  record: (eventId: string, r: CheckinResult) => Promise<void>;
  /** Ignore audio rules on these sources until then: the check-in's own voice, and "help", must not raise events. */
  mute?: (sourceIds: string[], untilMs: number) => void;
  now?: () => number;
  timeoutMs?: number;
};

export type CheckinDispatcher = { handle(e: ConfirmedEvent): Promise<void> };

const HUB = "hub";
const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));
const noAnswer = (reason: string): CheckinResult => ({ outcome: "no-answer", transcript: "", reason });

function fromReply(r: Record<string, unknown>): CheckinResult {
  if (r.type !== "checkin" || !CHECKIN_OUTCOMES.includes(r.outcome as CheckinOutcome)) {
    return noAnswer(`bad reply: ${String(r.reason ?? r.type)}`);
  }
  return { outcome: r.outcome as CheckinOutcome, transcript: oneLine(r.transcript) };
}

export function createCheckinDispatcher(deps: CheckinDispatcherDeps): CheckinDispatcher {
  const timeoutMs = deps.timeoutMs ?? NODE_TIMEOUT_MS;
  const now = deps.now ?? Date.now;
  /** Devices with a check-in running: "hub" or a phone's source id. */
  const busy = new Set<string>();

  async function onPhone(phone: PhoneTarget): Promise<CheckinResult> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<CheckinResult>((resolve) => {
      timer = setTimeout(() => resolve(noAnswer("phone check-in timed out")), timeoutMs);
    });
    try {
      return await Promise.race([
        phone.send({ type: "check-in" }, { timeoutMs }).then(fromReply, (e) => noAnswer(errMsg(e))),
        timeout,
      ]);
    } finally {
      clearTimeout(timer);
    }
  }

  /** null: the source has no speaker to ask through (e.g. an RTSP camera): record nothing, the minute sweep escalates. */
  async function check(e: ConfirmedEvent): Promise<CheckinResult | null> {
    const sid = e.source.id;
    const onHub = deps.hubSourceIds().includes(sid);
    const phone = onHub ? undefined : deps.phones().find((p) => p.id === sid);
    if (!onHub && !phone) return null;
    const device = onHub ? HUB : sid;
    if (busy.has(device)) return noAnswer("busy");
    busy.add(device);
    const muted = onHub ? deps.hubSourceIds() : [sid];
    deps.mute?.(muted, now() + timeoutMs + MUTE_TAIL_MS);
    try {
      return onHub ? await deps.run().catch((err) => noAnswer(errMsg(err))) : await onPhone(phone!);
    } finally {
      busy.delete(device);
      deps.mute?.(muted, now() + MUTE_TAIL_MS); // audio rules (e.g. a smoke alarm) resume soon after it ends
    }
  }

  return {
    async handle(e) {
      if (e.rule.id !== FALL_RULE_ID) return;
      const r = await check(e);
      if (!r) return;
      if (r.reason) console.warn(`check-in ${e.eventId}: no-answer (${r.reason})`);
      try {
        await deps.record(e.eventId, r);
      } catch (err) {
        console.error(`check-in ${e.eventId}: could not record`, err);
      }
    },
  };
}
