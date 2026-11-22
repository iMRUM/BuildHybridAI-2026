import { Timestamp } from "firebase/firestore";
import type { CloudVerdict, DeviceVerdict, EventDoc, Rule } from "../../rules/model";

export const dv: DeviceVerdict = { match: true, confidence: 0.9, personPresent: false, note: "", latencyMs: 5000 };
export const cv = (match: boolean): CloudVerdict => ({ match, confidence: 0.9, note: "", latencyMs: 1500 });

export function event(p: Partial<EventDoc> = {}): EventDoc {
  return {
    id: "e1",
    ruleId: "r1",
    ruleName: "Unattended fire",
    ruleKind: "builtin",
    severity: "critical",
    modality: "visual",
    sourceId: "s1",
    sourceName: "Kitchen cam",
    room: "Kitchen",
    device: dv,
    cloud: null,
    status: "confirmed",
    alertText: "Smoke near the stove",
    actions: [],
    unattended: true,
    snapshotPath: null,
    clipPath: null,
    createdAt: Timestamp.fromMillis(1_000_000),
    ack: null,
    notifiedAt: null,
    escalatedAt: null,
    ...p,
  };
}

export function rule(p: Partial<Rule> = {}): Rule {
  return {
    id: "r1",
    kind: "custom",
    name: "Unattended fire",
    modality: "visual",
    detect: "fire",
    sources: "all",
    severity: "critical",
    actions: [],
    cooldownSec: 60,
    confirmInCloud: false,
    enabled: true,
    ...p,
  } as Rule;
}
