// Turns a cloud result into an event outcome. Thresholds are tuned with tools/harness.
import type { CloudVerdict } from "../../rules/model";
import type { CloudResult } from "./types";

export const DEFAULT_THRESHOLD = 0.5;

/**
 * Per built-in rule; absent rules (including custom ones) use DEFAULT_THRESHOLD.
 * Harness 2026-11-18: confidences come back near 0.01–0.05 or 0.98–1.0, so moving the
 * threshold changes nothing; every rule stays at the default.
 */
export const CLOUD_THRESHOLDS: Readonly<Record<string, number>> = {};

export function thresholdFor(ruleId: string): number {
  return CLOUD_THRESHOLDS[ruleId] ?? DEFAULT_THRESHOLD;
}

/**
 * "undecided" means the cloud could not answer (quota, timeout, unavailable, bad reply).
 * P08: keep the device-only outcome for critical rules (fail open) and log the reason.
 */
export function decide(result: CloudResult, threshold = thresholdFor(result.ruleId)): "confirmed" | "dismissed" | "undecided" {
  if (!result.ok) return "undecided";
  return result.match && result.confidence >= threshold ? "confirmed" : "dismissed";
}

export function toCloudVerdict(result: Extract<CloudResult, { ok: true }>): CloudVerdict {
  return { match: result.match, confidence: result.confidence, note: result.note, latencyMs: result.latencyMs };
}
