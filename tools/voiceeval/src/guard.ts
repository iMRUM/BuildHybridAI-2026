// Cloud calls run only on the free quota project, and only until it starts billing.
export const QUOTA_END = Date.parse("2026-11-23T23:59:00-08:00");

export function callsAllowed(envName: string, now: Date): { ok: boolean; why?: string } {
  if (envName !== "quota") return { ok: false, why: `not the quota project (env "${envName}"); run with --mode quota` };
  if (now.getTime() >= QUOTA_END) return { ok: false, why: "the quota ended Mon 2026-11-23 23:59 PT; calls would be billed" };
  return { ok: true };
}
