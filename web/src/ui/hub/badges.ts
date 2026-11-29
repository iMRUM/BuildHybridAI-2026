// P91: the camera card's status badge and rule chips, derived from the same decisions and events
// as the tile verdict. Spec: docs/superpowers/specs/2026-11-29-p91-camera-card-ready-badge-and-rule-chips-design.md
import type { CloudStop } from "../../inference/router/cap";
import { ruleLabel, type EventDoc, type Rule, type Severity, type Source } from "../../rules/model";
import type { HubDecision } from "./routerPort";
import type { HubSourceView } from "./useHubSources";
import { isOpenAlert, verdictDecision } from "./verdict";

export type OffReason = "Offline" | "Connecting" | "Checks stopped" | "Checks paused" | "Cloud paused" | "Cloud limit" | "No rules";
export type BadgeState = { kind: "ready" } | { kind: "checking" } | { kind: "alert"; severity: Severity; label: string } | { kind: "off"; reason: OffReason };
export type ChipState = "idle" | "checking" | "matched" | "grayed";
export type Chip = { ruleId: string; label: string; name: string; severity: Severity; state: ChipState };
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
  const chips = (stateOf: (id: string) => ChipState): Chip[] => {
    const all = applicable.map((r) => ({ ruleId: r.id, label: ruleLabel(r), name: r.name, severity: r.severity, state: stateOf(r.id) }));
    // What fired, or is being checked, leads the row.
    const lead = (c: Chip) => c.state === "matched" || c.state === "checking";
    return [...all.filter(lead), ...all.filter((c) => !lead(c))];
  };
  const idle = () => chips(() => "idle");
  const alert = (ids: string[], severity: Severity, label: string): CardBadges => {
    const hit = new Set(ids);
    return { badge: { kind: "alert", severity, label }, chips: chips((id) => (hit.has(id) ? "matched" : "grayed")) };
  };
  const off = (reason: OffReason): CardBadges => ({ badge: { kind: "off", reason }, chips: idle() });

  // An alert still waiting on, or for, an answer comes first: the band and the answers say so too.
  const mine = events.filter((e) => e.sourceId === source.id);
  // The newest event that still wants something decides (an old stuck pending never hides a newer alarm).
  const live = mine.find((e) => (e.status === "pending" && e.ack === null) || isOpenAlert(e));
  if (live?.status === "pending") return { badge: { kind: "checking" }, chips: chips((id) => (id === live.ruleId ? "checking" : "idle")) };
  const open = live;
  if (open) {
    const rule = byId.get(open.ruleId);
    return alert([open.ruleId], open.severity, rule ? ruleLabel(rule) : open.ruleName);
  }
  // While a rule cools down the router does not ask about it, so a later "nothing" says nothing
  // about it: its match stands until the cooldown ends (seen live: the cat, an info rule, went Ready).
  const cooling = mine.find((e) => {
    const rule = byId.get(e.ruleId);
    const at = e.createdAt?.toMillis();
    return e.status !== "dismissed" && e.ack === null && rule !== undefined && at !== undefined && now < at + rule.cooldownSec * 1000;
  });
  if (cooling) return alert([cooling.ruleId], cooling.severity, ruleLabel(byId.get(cooling.ruleId)!));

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
