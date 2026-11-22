// Which cloud calls a harness run makes, and which labels each call is scored against.
import type { CloudResult } from "../../../web/src/inference/cloud/types";
import type { ClipEntry } from "./manifest";
import { costUsd, estimateCall } from "./pricing";

export const FIRE_RULES = ["unattended-fire", "fire-attended"];
/** Visual rules asked as their own question (everything but the shared fire question). */
export const OTHER_VISUAL_RULES = ["person-fallen", "stove-left-on"];
export const VISUAL_RULES = [...FIRE_RULES, ...OTHER_VISUAL_RULES];
export const AUDIO_RULES = ["smoke-alarm", "baby-crying", "glass-breaking", "call-for-help"];
/** Audio clips are ~6 s; the estimate assumes a little more. */
const AUDIO_EST_SEC = 8;

export type Job = {
  clipId: string;
  kind: "visual" | "audio";
  /** Rules sent to the model: one for visual, every selected audio rule for audio. */
  callRuleIds: string[];
  /** Labels this call is scored against (rule id → expected match). */
  score: Record<string, boolean>;
  frames: number;
  /** Which repeat this job is (0-based). */
  repeat: number;
};

const pick = (labels: Record<string, boolean>, ids: string[]) =>
  Object.fromEntries(Object.entries(labels).filter(([k]) => ids.includes(k)));

/** `maxFrames` (P46): the config's frame count; a clip sends at most its own spec's count. */
export function planJobs(clips: ClipEntry[], selected: string[], repeats: number, maxFrames = 5): Job[] {
  const once: Omit<Job, "repeat">[] = [];
  for (const c of clips) {
    if (c.modality === "visual") {
      const frames = Math.min(c.frames?.count ?? 1, Math.max(1, maxFrames));
      // Both fire rules share one question (FIRE_DETECT); the call uses the labelled one.
      const fire = pick(c.labels, FIRE_RULES.filter((r) => selected.includes(r)));
      const fireRule = Object.keys(fire)[0];
      if (fireRule) once.push({ clipId: c.id, kind: "visual", callRuleIds: [fireRule], score: fire, frames });
      for (const id of OTHER_VISUAL_RULES)
        if (id in c.labels && selected.includes(id))
          once.push({ clipId: c.id, kind: "visual", callRuleIds: [id], score: pick(c.labels, [id]), frames });
    } else {
      const callRuleIds = AUDIO_RULES.filter((r) => selected.includes(r));
      const score = pick(c.labels, callRuleIds);
      if (callRuleIds.length && Object.keys(score).length) once.push({ clipId: c.id, kind: "audio", callRuleIds, score, frames: 0 });
    }
  }
  return Array.from({ length: Math.max(1, repeats) }, (_, repeat) => once.map((j) => ({ ...j, repeat }))).flat();
}

export function estimateJobUsd(job: Job, model: string): number {
  return costUsd(estimateCall(job.kind, job.frames, job.kind === "audio" ? AUDIO_EST_SEC : 0), model);
}

/**
 * What one call really cost: its reported usage; nothing when it failed before reaching
 * the model (App Check, network, quota); the estimate for a timeout, which may have run.
 */
export function callCostUsd(results: CloudResult[], job: Job, model: string): number {
  const usage = results.find((r) => r.usage)?.usage;
  if (usage) return costUsd(usage, model);
  if (results.some((r) => !r.ok && r.reason === "timeout")) return estimateJobUsd(job, model);
  return 0;
}

export function estimateRunUsd(jobs: Job[], model: string): number {
  return jobs.reduce((s, j) => s + estimateJobUsd(j, model), 0);
}
