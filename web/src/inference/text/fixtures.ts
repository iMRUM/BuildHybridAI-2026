// A demo-shaped event log (P36), times relative to `now`. Tests and the dev seed use it;
// P14's demo household can reuse it as its seed.
import { Timestamp } from "firebase/firestore";
import type { EscalationResult, EventDoc, Modality, Severity } from "../../rules/model";

const H = 3_600_000;
const M = 60_000;

export type EventSpec = {
  id: string;
  ago: number;
  ruleId: string;
  ruleName: string;
  ruleKind: "builtin" | "custom";
  severity: Severity;
  modality: Modality;
  room: string;
  sourceName: string;
  status: EventDoc["status"];
  cloud: boolean | null;
  alertText: string | null;
  ack: "seen" | "false_alarm" | null;
  escalated: boolean;
  unattended: boolean | null;
  /** P52 outcome; omitted for events from before P52. */
  escalationResult?: EscalationResult;
  /** P60 per-backup outcomes keyed by uid; omitted for events from before P60. */
  escalationRecipients?: Record<string, EscalationResult>;
};

export function eventFromSpec(now: number, s: EventSpec): EventDoc {
  const at = now - s.ago;
  return {
    id: s.id,
    ruleId: s.ruleId,
    ruleName: s.ruleName,
    ruleKind: s.ruleKind,
    severity: s.severity,
    modality: s.modality,
    sourceId: `src-${s.room.toLowerCase().replace(/\s+/g, "-")}`,
    sourceName: s.sourceName,
    room: s.room,
    device: s.modality === "visual" ? { match: true, confidence: 0.9, personPresent: false, note: "", latencyMs: 1200 } : null,
    cloud: s.cloud === null ? null : { match: s.cloud, confidence: 0.9, note: "", latencyMs: 2400 },
    status: s.status,
    alertText: s.alertText,
    actions: [],
    unattended: s.unattended,
    snapshotPath: null,
    clipPath: null,
    createdAt: Timestamp.fromMillis(at),
    ack: s.ack ? { by: "owner", at: Timestamp.fromMillis(at + 5 * M), kind: s.ack } : null,
    notifiedAt: Timestamp.fromMillis(at + 2000),
    escalatedAt: s.escalated ? Timestamp.fromMillis(at + 60_000) : null,
    ...(s.escalationResult ? { escalationResult: s.escalationResult } : {}),
    ...(s.escalationRecipients ? { escalationRecipients: s.escalationRecipients } : {}),
  };
}

const base = { ruleKind: "builtin" as const, ack: null, escalated: false, unattended: null };

/** 7 events, newest first: baby crying, fall, unattended fire (escalated), dismissed fire, cat ×3. */
export function demoEvents(now: number): EventDoc[] {
  return [
    eventFromSpec(now, { ...base, id: "e-baby", ago: 1 * H, ruleId: "baby-crying", ruleName: "Baby crying", severity: "warning", modality: "audio", room: "Nursery", sourceName: "Nursery mic", status: "confirmed", cloud: true, alertText: "A baby is crying in the Nursery." }),
    eventFromSpec(now, { ...base, id: "e-fall", ago: 2 * H, ruleId: "person-fallen", ruleName: "Person fallen", severity: "critical", modality: "visual", room: "Hallway", sourceName: "Hallway phone", status: "confirmed", cloud: true, alertText: "Someone has fallen in the Hallway and is not moving.", ack: "seen" }),
    eventFromSpec(now, { ...base, id: "e-fire", ago: 3 * H, ruleId: "fire-unattended", ruleName: "Unattended fire", severity: "critical", modality: "visual", room: "Kitchen", sourceName: "Kitchen laptop", status: "confirmed", cloud: true, alertText: "Smoke near the stove in the Kitchen and no one is in the room.", escalated: true, unattended: true }),
    eventFromSpec(now, { ...base, id: "e-fire-fa", ago: 5 * H, ruleId: "fire-unattended", ruleName: "Unattended fire", severity: "critical", modality: "visual", room: "Kitchen", sourceName: "Kitchen laptop", status: "dismissed", cloud: false, alertText: null, unattended: true }),
    ...[6 * H, 6 * H + 20 * M, 6 * H + 40 * M].map((ago, i) =>
      eventFromSpec(now, { ...base, id: `e-cat-${i}`, ago, ruleId: "cat-counter", ruleName: "Cat on counter", ruleKind: "custom", severity: "warning", modality: "visual", room: "Kitchen", sourceName: "Kitchen laptop", status: "confirmed", cloud: null, alertText: "Cat on counter in the Kitchen.", ack: "seen" }),
    ),
  ];
}
