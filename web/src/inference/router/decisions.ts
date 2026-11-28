// From one on-device (or cloud-vision) answer to event candidates (spec §5.2, §5.3):
// presence first, then fire resolution by room presence, the still timer for falls,
// and the per-rule cooldown. Once a room's fire resolves unattended, it stays unattended
// until no fire has been seen there for the unattended window (P25): one false
// `personPresent` from Nano must not turn an unattended fire into "people present".
import { inRoom } from "../../rules/inRoom";
import { CooldownGate } from "../../rules/cooldown";
import { resolveFireRule, rulesForSource } from "../../rules/merge";
import { roomKey, type DeviceVerdict, type HouseholdSettings, type Rule, type Source } from "../../rules/model";
import { PresenceTracker } from "../../rules/presence";
import { StillnessTracker } from "../../rules/stillness";
import { isDeviceMatch, type ParsedDevice, type Question } from "./devicePrompt";

/** A still run is reset when a source's checks are further apart than this (missed heartbeats). */
export const STILL_GAP_MS = 60_000;

/** A stove (or other `yieldsTo: "fire"` rule) stays quiet this long after a fire match on the same camera. */
export const FIRE_YIELD_MS = 60_000;

export type VisualCandidate = { rule: Rule; device: DeviceVerdict; unattended: boolean | null; localText: string };
export type VisualOutcome = {
  candidates: VisualCandidate[];
  skipped: { ruleIds: string[]; outcome: "cooldown" | "no-rule" | "attended" | "yielded" }[];
  anyMatch: boolean;
};

function windowWords(sec: number): string {
  if (sec >= 60 && sec % 60 === 0) {
    const m = sec / 60;
    return `${m} minute${m === 1 ? "" : "s"}`;
  }
  return `${sec} seconds`;
}

export function localAlertText(rule: Rule, room: string, unattended: boolean | null, windowSec: number): string {
  const isFire = rule.kind === "builtin" && rule.detectGroup === "fire";
  if (isFire && unattended)
    return `Possible fire or smoke in the ${room}, and no one has been seen there for ${windowWords(windowSec)}.`;
  if (isFire) return `Possible fire or smoke in the ${room}. People are in the room.`;
  if (unattended && rule.kind === "builtin" && rule.condition === "unattended")
    return `${inRoom(rule.name, room)}, and no one has been seen there for ${windowWords(windowSec)}.`;
  return `${inRoom(rule.name, room)}.`;
}

export class VisualDecider {
  private lastCheck = new Map<string, number>();
  /** Per room: when fire last resolved unattended there. */
  private fireLatch = new Map<string, number>();
  /** Per source: when a fire question last matched the device there (whether or not a fire rule resolved). */
  private lastFireMatch = new Map<string, number>();

  constructor(private readonly deps: { presence: PresenceTracker; stillness: StillnessTracker; cooldown: CooldownGate }) {}

  decide(args: {
    source: Source;
    rules: Rule[];
    questions: Question[];
    parsed: ParsedDevice;
    at: number;
    latencyMs: number;
    settings: HouseholdSettings;
  }): VisualOutcome {
    const { source, rules, questions, parsed, at, latencyMs, settings } = args;
    const { presence, stillness, cooldown } = this.deps;
    presence.observe(source.room, source.id, parsed.personPresent, at);

    const prev = this.lastCheck.get(source.id);
    this.lastCheck.set(source.id, at);
    const gap = prev !== undefined && at - prev > STILL_GAP_MS;

    const mine = rulesForSource(rules, source);
    const out: VisualOutcome = { candidates: [], skipped: [], anyMatch: false };

    if (questions.some((q) => q.group === "fire" && isDeviceMatch(parsed.answers.get(q.q)))) {
      this.lastFireMatch.set(source.id, at);
    }

    for (const q of questions) {
      const ans = parsed.answers.get(q.q);
      if (!ans) continue; // unanswered is not "no": no fire decision, and the still run is left as it was
      const matched = isDeviceMatch(ans);
      if (matched) out.anyMatch = true;
      const device: DeviceVerdict = {
        match: ans.match,
        confidence: ans.confidence,
        personPresent: parsed.personPresent,
        note: ans.note,
        latencyMs,
      };

      const consider = (rule: Rule, unattended: boolean | null, windowSec = settings.unattendedWindowSec) => {
        if (!cooldown.allow(rule, source.id, at)) {
          out.skipped.push({ ruleIds: [rule.id], outcome: "cooldown" });
          return;
        }
        out.candidates.push({
          rule,
          device,
          unattended,
          localText: localAlertText(rule, source.room, unattended, windowSec),
        });
      };

      if (q.group === "fire") {
        if (!matched) continue;
        const key = roomKey(source.room);
        const latchedAt = this.fireLatch.get(key);
        const latched = latchedAt !== undefined && at - latchedAt < settings.unattendedWindowSec * 1000;
        const unattended = latched || presence.isUnattended(source.room, at, settings.unattendedWindowSec);
        const rule = resolveFireRule(mine, unattended);
        if (unattended && rule) this.fireLatch.set(key, at);
        else if (!unattended) this.fireLatch.delete(key);
        if (!rule) out.skipped.push({ ruleIds: q.ruleIds, outcome: "no-rule" });
        else consider(rule, unattended);
        continue;
      }

      for (const id of q.ruleIds) {
        const rule = mine.find((r) => r.id === id);
        if (!rule) continue;
        const still = rule.kind === "builtin" ? rule.stillForSec : undefined;
        if (rule.kind === "builtin" && rule.condition === "unattended") {
          if (!matched) continue;
          const fireAt = this.lastFireMatch.get(source.id);
          if (rule.yieldsTo === "fire" && fireAt !== undefined && at - fireAt <= FIRE_YIELD_MS) {
            out.skipped.push({ ruleIds: [rule.id], outcome: "yielded" });
            continue;
          }
          const win = rule.unattendedForSec ?? settings.unattendedWindowSec;
          if (presence.isUnattended(source.room, at, win)) consider(rule, true, win);
          else out.skipped.push({ ruleIds: [rule.id], outcome: "attended" });
        } else if (still !== undefined) {
          if (gap) stillness.reset(source.id);
          stillness.observe(source.id, matched, at);
          if (matched && stillness.isStill(source.id, at, still)) consider(rule, null);
        } else if (matched) {
          consider(rule, null);
        }
      }
    }
    return out;
  }
}
