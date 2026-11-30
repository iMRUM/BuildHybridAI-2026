// Cloud calls run on the free quota project until it starts billing, or on the main project
// only with an explicit billed opt-in (?billed=1 on the page, P98). Every call is under the page's cap.
export const QUOTA_END = Date.parse("2026-11-22T23:59:00-08:00");

export function callsAllowed(envName: string, now: Date, billed = false): { ok: boolean; why?: string } {
  if (envName === "main")
    return billed ? { ok: true } : { ok: false, why: "the main project is billed; run with ?billed=1 to allow billed calls on the main project" };
  if (envName !== "quota") return { ok: false, why: `not the quota project (env "${envName}"); run with --mode quota` };
  if (now.getTime() >= QUOTA_END) return { ok: false, why: "the quota ended Sun 2026-11-22 23:59 PT (Mon 00:00 PT); calls would be billed" };
  return { ok: true };
}
