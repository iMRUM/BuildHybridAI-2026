// Runs one sweep config, a call at a time (P46). Kept apart from the page so its stop rules and
// cost accounting are unit-tested: it stops before any call after the quota closes, on Stop, or at
// the budget cap, and then returns a record with complete: false.
import type { CloudResult } from "../../../web/src/inference/cloud/types";
import type { Budget } from "./budget";
import type { Outcome } from "./metrics";
import { callCostUsd, estimateJobUsd, type Job } from "./plan";
import { PRICES } from "./pricing";
import { quotaOpen, type RunConfig, type SweepRecord } from "./sweep";

export type RunRow = Outcome & { costUsd: number };

export type RunDeps = {
  jobs: Job[];
  /** Makes one cloud call for the job; may throw for media that cannot be read. */
  runJob: (job: Job) => Promise<{ results: CloudResult[]; gate?: Outcome["gate"] }>;
  now: () => number;
  /** True on the quota project: no call after QUOTA_ENDS_MS. */
  onQuota: boolean;
  budget: Budget;
  stopRequested: () => boolean;
  onProgress: (rows: RunRow[], costUsd: number, message: string) => void;
  /** Loads what the config needs before its first call (example sounds); runs after the quota check. */
  prepare?: () => Promise<void>;
};

export async function runConfigWith(cfg: RunConfig, d: RunDeps): Promise<SweepRecord & { rows: RunRow[] }> {
  const rows: RunRow[] = [];
  const date = new Date(d.now()).toISOString();
  let cost = 0;
  const record = (complete: boolean, error?: string) => ({ config: cfg, date, complete, rows, costUsd: cost, ...(error ? { error } : {}) });
  const quotaClosed = () => d.onQuota && !quotaOpen(d.now());
  if (!(cfg.model in PRICES)) return record(false, `no price for ${cfg.model} in pricing.ts`);
  if (quotaClosed()) {
    d.onProgress(rows, cost, "Quota closed at Sun 2026-11-22 23:59 PT (Mon 00:00 PT): no more calls on the quota project.");
    return record(false, "quota closed");
  }
  if (d.prepare) {
    try {
      await d.prepare();
    } catch (err) {
      return record(false, `references: ${String(err)}`);
    }
  }
  for (const [i, job] of d.jobs.entries()) {
    if (d.stopRequested()) {
      d.onProgress(rows, cost, `${cfg.label}: stopped after ${i} of ${d.jobs.length} calls.`);
      return record(false, "stopped");
    }
    if (quotaClosed()) {
      d.onProgress(rows, cost, "Quota closed at Sun 2026-11-22 23:59 PT (Mon 00:00 PT): no more calls on the quota project.");
      return record(false, "quota closed");
    }
    if (!d.budget.canAfford(estimateJobUsd(job, cfg.model))) {
      d.onProgress(rows, cost, `Stopped: the next call would cross the $${d.budget.capUsd.toFixed(2)} cap.`);
      return record(false, "budget cap");
    }
    d.onProgress(rows, cost, `${cfg.label}: call ${i + 1} of ${d.jobs.length}: ${job.clipId} (${job.callRuleIds.join(", ")})…`);
    // A clip that cannot be read (e.g. a video seek that never finishes) counts as an error for
    // that clip instead of ending the whole run.
    const { results, gate } = await d.runJob(job).catch((err) => ({
      results: job.callRuleIds.map(
        (ruleId): CloudResult => ({
          ok: false,
          reason: "unavailable",
          message: `media: ${String(err)}`,
          ruleId,
          latencyMs: 0,
          model: cfg.model,
          promptVersion: cfg.promptVersion,
          usage: null,
        }),
      ),
      gate: undefined,
    }));
    const callCost = callCostUsd(results, job, cfg.model);
    d.budget.add(callCost);
    cost += callCost;
    // One call's cost and tokens, split evenly over the rows it is scored on.
    const usage = results.find((r) => r.usage)?.usage;
    const scored = results.filter((r) => r.ruleId in job.score);
    const n = Math.max(1, scored.length);
    for (const result of scored)
      rows.push({
        clipId: job.clipId,
        ruleId: result.ruleId,
        label: job.score[result.ruleId],
        result,
        repeat: job.repeat,
        costUsd: callCost / n,
        inputTokens: (usage?.inputTokens ?? 0) / n,
        outputTokens: (usage?.outputTokens ?? 0) / n,
        ...(gate ? { gate } : {}),
      });
    d.onProgress(rows, cost, "");
  }
  return record(true);
}
