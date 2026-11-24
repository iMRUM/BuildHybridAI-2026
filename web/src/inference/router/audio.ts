// Audio events go straight to the cloud (spec §5.3): one classifyAudio call per sound for
// all active audio rules on that mic. A smoke-alarm match needs the T3/T4 beep pattern
// (P06 harness: appliance beeps and kettles fool the model). Rules cooling down on that
// mic are left out of the call, and a sound whose rules all cool makes none (P57).
// A heartbeat (P77) asks only the mic's custom audio rules, and stops at half the daily calls.
import type { CooldownGate } from "../../rules/cooldown";
import { rulesForSource } from "../../rules/merge";
import type { Rule, Source } from "../../rules/model";
import type { AudioTriggerEvent } from "../../triggers";
import { TRIGGER_DEFAULTS } from "../../triggers/defaults";
import { decide, type CloudResult, type CloudVerifier } from "../cloud";
import { capLimits, STOP_REASON, type CloudStop } from "./cap";
import type { Decision } from "./stats";

export const ALARM_HOLD_MS = 6_000;
/** P77: the heartbeat stops once this share of the day's cloud calls is used. */
export const HEARTBEAT_BUDGET_SHARE = 0.5;
/** The engine's clip length (P55: 2 s before + 3 s after the trigger). */
const CLIP_MS = TRIGGER_DEFAULTS.clipBeforeMs + TRIGGER_DEFAULTS.clipAfterMs;
const KEY_TTL_MS = 60_000;
const SMOKE_ALARM = "smoke-alarm";

/** `frame`: the camera frame nearest the sound's onset, for the alert snapshot (P24). */
export type AudioWrite = { rule: Rule; result: Extract<CloudResult, { ok: true }>; frame: Blob | null };

export type AudioDeps = {
  classify: CloudVerifier["classifyAudio"];
  tryCall: (at: number) => boolean;
  /** Cloud calls already made today (P77 heartbeat budget). */
  callsUsed: (at: number) => number;
  /** Why the cloud is stopped (P58), for the decision log. */
  stop: (at: number) => CloudStop | null;
  cooldown: CooldownGate;
  now: () => number;
  setTimer: (fn: () => void, ms: number) => unknown;
  write: (w: AudioWrite, source: Source) => Promise<void>;
  log: (d: Decision) => void;
  addTokens: (n: number) => void;
  blobToBase64: (b: Blob) => Promise<string>;
};

type Held = { write: AudioWrite; done: boolean };
type Entry = { at: number; pattern: AudioTriggerEvent["alarmPattern"]; held: Held | null };

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export class AudioCoordinator {
  private entries = new Map<string, Entry>();

  constructor(private readonly deps: AudioDeps) {}

  handle(source: Source, rules: Rule[], e: AudioTriggerEvent): void {
    const now = this.deps.now();
    for (const [k, v] of this.entries) if (now - v.at > KEY_TTL_MS) this.entries.delete(k);

    const key = `${source.id}|${e.at}`;
    const existing = this.entries.get(key);
    if (existing) {
      if (e.alarmPattern) existing.pattern = e.alarmPattern;
      if (existing.pattern && existing.held && !existing.held.done) {
        existing.held.done = true;
        void this.write(existing.held.write, source, e.at);
      }
      return;
    }

    // P77: a heartbeat is for custom rules on steady ambient sound; built-ins keep their level trigger.
    const heartbeat = e.reason === "heartbeat";
    const mine = rulesForSource(rules, source).filter((r) => r.modality === "audio" && (!heartbeat || r.kind === "custom"));
    if (mine.length === 0) return;
    // Kept even when nothing is asked, so a follow-up for this sound makes no call either.
    const entry: Entry = { at: e.at, pattern: e.alarmPattern, held: null };
    this.entries.set(key, entry);

    const base = {
      at: e.at, where: "cloud" as const, kind: "audio" as const, sourceId: source.id, sourceName: source.name, room: source.room, framesSent: 0,
      ...(heartbeat ? { trigger: "heartbeat" as const } : {}),
    };
    // P57: a rule cooling down on this mic would drop its event anyway, so it is not asked about.
    const audioRules = mine.filter((r) => !this.deps.cooldown.cooling(r, source.id, e.at));
    if (audioRules.length === 0) {
      this.deps.log({ ...base, ruleIds: mine.map((r) => r.id), outcome: "cooldown", latencyMs: null, reason: "cooling down" });
      return;
    }
    const ruleIds = audioRules.map((r) => r.id);
    const held = mine.filter((r) => !audioRules.includes(r)).map((r) => r.id);
    // The tile keeps its last verdict rather than read "nothing" into a rule nobody asked.
    const asked = held.length > 0 ? { ...base, heldRuleIds: held } : base;
    // The heartbeat never spends the half of the day's calls the cameras and level events need.
    // A pause or the cap says why first, as for a level event.
    if (heartbeat && !this.deps.stop(now) && this.deps.callsUsed(now) >= capLimits().dailyCalls * HEARTBEAT_BUDGET_SHARE) {
      this.deps.log({ ...asked, ruleIds, outcome: "skipped", latencyMs: null, reason: "heartbeat budget" });
      return;
    }
    if (!this.deps.tryCall(now)) {
      this.deps.log({ ...asked, ruleIds, outcome: "skipped", latencyMs: null, reason: STOP_REASON[this.deps.stop(now) ?? "limit"] });
      return;
    }
    void this.run(source, audioRules, e, entry, asked);
  }

  private async run(
    source: Source,
    audioRules: Rule[],
    e: AudioTriggerEvent,
    entry: Entry,
    base: Omit<Decision, "ruleIds" | "outcome" | "latencyMs">,
  ): Promise<void> {
    const ruleIds = audioRules.map((r) => r.id);
    let results: CloudResult[];
    try {
      const blob = await e.clip();
      const data = await this.deps.blobToBase64(blob);
      results = await this.deps.classify({
        rules: audioRules,
        clip: { mimeType: blob.type || "audio/wav", data, durationMs: CLIP_MS },
        room: source.room,
        sourceName: source.name,
      });
    } catch (err) {
      this.deps.log({ ...base, ruleIds, outcome: "error", latencyMs: null, reason: message(err) });
      return;
    }

    const usage = results[0]?.usage;
    if (usage) this.deps.addTokens(usage.inputTokens + usage.outputTokens);
    const outcomes = results.map((r) => decide(r));
    const failed = results.find((r) => !r.ok);
    const outcome = outcomes.includes("confirmed")
      ? "match"
      : outcomes.every((o) => o === "undecided")
        ? "undecided"
        : "no-match";
    this.deps.log({
      ...base,
      ruleIds,
      // The tile names the matched rule, not the first one asked about.
      ...(outcome === "match" ? { decidedRuleIds: results.filter((_, i) => outcomes[i] === "confirmed").map((r) => r.ruleId) } : {}),
      outcome,
      latencyMs: results[0]?.latencyMs ?? null,
      ...(failed && !failed.ok ? { reason: failed.reason } : {}),
    });

    results.forEach((r, i) => {
      if (outcomes[i] !== "confirmed" || !r.ok) return;
      const rule = audioRules.find((x) => x.id === r.ruleId);
      if (!rule) return;
      const w: AudioWrite = { rule, result: r, frame: e.frame };
      if (rule.id !== SMOKE_ALARM || entry.pattern) {
        void this.write(w, source, e.at);
        return;
      }
      const held: Held = { write: w, done: false };
      entry.held = held;
      const wait = Math.max(0, e.at + ALARM_HOLD_MS - this.deps.now());
      this.deps.setTimer(() => {
        if (held.done) return;
        held.done = true;
        if (entry.pattern) void this.write(w, source, e.at);
        else this.deps.log({ ...base, ruleIds: [rule.id], outcome: "rejected", latencyMs: null, reason: "no alarm pattern" });
      }, wait);
    });
  }

  private async write(w: AudioWrite, source: Source, at: number): Promise<void> {
    const base = { at, where: "cloud" as const, kind: "audio" as const, sourceId: source.id, sourceName: source.name, room: source.room, framesSent: 0, ruleIds: [w.rule.id], latencyMs: null };
    if (!this.deps.cooldown.allow(w.rule, source.id, at)) {
      this.deps.log({ ...base, outcome: "cooldown" });
      return;
    }
    try {
      await this.deps.write(w, source);
    } catch (err) {
      this.deps.log({ ...base, outcome: "error", reason: message(err) });
    }
  }
}
