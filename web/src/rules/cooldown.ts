import type { Rule } from "./model";

/** Per rule, per source: at most one event per cooldown window. */
export class CooldownGate {
  private last = new Map<string, number>();

  allow(rule: Pick<Rule, "id" | "cooldownSec">, sourceId: string, atMs: number): boolean {
    if (this.cooling(rule, sourceId, atMs)) return false;
    this.last.set(key(rule, sourceId), atMs);
    return true;
  }

  /** Would `allow` refuse this event now? Records nothing (P57: skip cloud calls whose result would be dropped). */
  cooling(rule: Pick<Rule, "id" | "cooldownSec">, sourceId: string, atMs: number): boolean {
    const prev = this.last.get(key(rule, sourceId));
    return prev !== undefined && atMs - prev < rule.cooldownSec * 1000;
  }
}

function key(rule: Pick<Rule, "id">, sourceId: string): string {
  return `${rule.id}\u0000${sourceId}`;
}
