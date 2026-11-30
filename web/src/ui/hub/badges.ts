// P91: the camera card's status badge and rule chips, derived from the same decisions and events
// as the tile verdict. Spec: docs/superpowers/specs/2026-11-29-p91-camera-card-ready-badge-and-rule-chips-design.md
import type { CloudStop } from "../../inference/router/cap";
import { ruleLabel, type EventDoc, type Rule, type Severity, type Source } from "../../rules/model";
import type { HubDecision } from "./routerPort";
import type { HubSourceView } from "./useHubSources";
import { cooldownLeft, isAlarm, isPendingCheck, leadEvent, verdictDecision } from "./verdict";

export type OffReason = "Offline" | "Connecting" | "Checks stopped" | "Checks paused" | "Cloud paused" | "Cloud limit" | "No rules";
export type BadgeState = { kind: "ready" } | { kind: "checking" } | { kind: "alert"; severity: Severity; label: string } | { kind: "off"; reason: OffReason };
export type ChipState = "idle" | "checking" | "matched" | "cooling" | "grayed";
/** `cooldownLeft`: seconds until the rule can fire again on this camera (P106), null when it is not cooling. */
export type Chip = { ruleId: string; label: string; name: string; severity: Severity; state: ChipState; cooldownLeft: number | null };
export type CardBadges = { badge: BadgeState; chips: Chip[] };
/**
 * Hub-wide state: on-device checks paused (no Nano, no cloud vision), router connected, cloud stopped,
 * and in cloud-vision mode the stop that keeps camera frames from the cloud (null otherwise).
 */
export type HubBadgeState = { videoPaused: boolean; connected: boolean; cloudStop: CloudStop | null; visionStop: CloudStop | null };

const RANK: Record<Severity, number> = { critical: 0, warning: 1, info: 2 };
const worst = (a: Severity, b: Severity): Severity => (RANK[a] <= RANK[b] ? a : b);

/** The enabled rules that watch this camera and fit what it can sense, most severe first. */
export function rulesForSource(source: Pick<Source, "id" | "modalities">, rules: Rule[]): Rule[] {
  return rules
    .filter((r) => r.enabled && (r.sources === "all" || r.sources.includes(source.id)))
    .filter((r) => source.modalities.includes(r.modality === "visual" ? "video" : "audio"))
    .sort(
      (a, b) =>
        RANK[a.severity] - RANK[b.severity] ||
        Number(a.kind === "custom") - Number(b.kind === "custom") ||
        ruleLabel(a).localeCompare(ruleLabel(b)),
    );
}

type Input = {
  view: Pick<HubSourceView, "source" | "status" | "error">;
  rules: Rule[];
  /** Router decisions, newest first; null when no router is connected. */
  decisions: HubDecision[] | null;
  events: EventDoc[];
  hub: HubBadgeState;
  now: number;
};

export function cardBadges({ view, rules, decisions, events, hub, now }: Input): CardBadges {
  const source = view.source;
  const applicable = rulesForSource(source, rules);
  const byId = new Map(rules.map((r) => [r.id, r] as const));
  const chips = (stateOf: (id: string) => ChipState, watching = true): Chip[] => {
    const all = applicable.map((r): Chip => {
      // P106: the rule can't fire again until its cooldown ends, even after an answer (the router's gate).
      // A card that is not watching shows none: nothing will check then anyway (critique).
      const left = watching ? cooldownLeft(source.id, r.id, events, byId, now) : null;
      const given = stateOf(r.id);
      const state = left !== null && (given === "idle" || given === "grayed") ? "cooling" : given;
      return { ruleId: r.id, label: ruleLabel(r), name: r.name, severity: r.severity, state, cooldownLeft: left };
    });
    // What fired, or is being checked, leads the row; then what is cooling down.
    const rank = (c: Chip) => (c.state === "matched" || c.state === "checking" ? 0 : c.state === "cooling" ? 1 : 2);
    return [0, 1, 2].flatMap((n) => all.filter((c) => rank(c) === n));
  };
  const idle = () => chips(() => "idle");
  const alert = (ids: string[], severity: Severity, label: string): CardBadges => {
    const hit = new Set(ids);
    return { badge: { kind: "alert", severity, label }, chips: chips((id) => (hit.has(id) ? "matched" : "grayed")) };
  };
  const off = (reason: OffReason): CardBadges => ({ badge: { kind: "off", reason }, chips: chips(() => "idle", false) });

  // An alert still waiting on, or for, an answer comes first: the band and the answers say so too.
  // A match also stands until its rule's cooldown ends, even past a later "no" (seen live: the cat,
  // an info rule, went Ready on a Nano miss; P99). One rule shared with the verdict line (P103).
  const lead = leadEvent(source.id, events, byId, now);
  // P110: a critical check stuck past CHECK_STALE_MS is the alarm again, as on the line and the buttons.
  if (lead && isPendingCheck(lead) && !isAlarm(lead, now)) return { badge: { kind: "checking" }, chips: chips((id) => (id === lead.ruleId ? "checking" : "idle")) };
  if (lead) {
    const rule = byId.get(lead.ruleId);
    return alert([lead.ruleId], lead.severity, rule ? ruleLabel(rule) : lead.ruleName);
  }

  if (view.status === "ended" || view.status === "error" || view.status === "needs-input") return off("Offline");
  if (view.status !== "live") return off("Connecting");
  if (applicable.length === 0) return off("No rules");
  if (view.error) return off("Checks stopped");
  // The router has not connected yet (hub start-up); a router that failed to start says why in its banner.
  if (!hub.connected) return off("Connecting");

  // Ready means really armed: at least one of its rules can be checked right now.
  const canCheck = applicable.some((r) => (r.modality === "visual" ? !hub.videoPaused && hub.visionStop === null : hub.cloudStop === null));
  if (!canCheck) {
    const stop = (applicable.some((r) => r.modality === "audio") && hub.cloudStop) || (applicable.some((r) => r.modality === "visual") && hub.visionStop) || null;
    return off(stop === "paused" ? "Cloud paused" : stop === "limit" ? "Cloud limit" : "Checks paused");
  }

  const d = decisions ? verdictDecision(source, decisions).decision : null;
  if (d && (d.outcome === "match" || d.outcome === "confirmed")) {
    // "match" with an empty decided list means matched, nothing decided yet (the verdict says "Watching…").
    if (d.decidedRuleIds && d.decidedRuleIds.length === 0) return { badge: { kind: "ready" }, chips: idle() };
    const ids = d.decidedRuleIds ?? d.ruleIds.slice(0, 1);
    const known = ids.map((id) => byId.get(id)).filter((r): r is Rule => !!r);
    if (known.length === 0) return alert(ids, "warning", "Rule matched");
    const top = known.reduce((a, b) => (worst(a.severity, b.severity) === a.severity ? a : b));
    return alert(ids, top.severity, ruleLabel(top));
  }
  return { badge: { kind: "ready" }, chips: idle() };
}
