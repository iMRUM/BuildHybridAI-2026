import type { Rule } from "./model";

/** Per rule, per source: at most one event per cooldown window. */
export class CooldownGate {
  private last = new Map<string, number>();

  allow(rule: Pick<Rule, "id" | "cooldownSec">, sourceId: string, atMs: number): boolean {
    const key = `${rule.id}\u0000${sourceId}`;
    const prev = this.last.get(key);
    if (prev !== undefined && atMs - prev < rule.cooldownSec * 1000) return false;
    this.last.set(key, atMs);
    return true;
  }
}
