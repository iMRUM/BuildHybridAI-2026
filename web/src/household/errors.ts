export type HouseholdErrorKind = "denied" | "offline" | "other";

export const HOUSEHOLD_ERROR_TEXT: Record<HouseholdErrorKind, string> = {
  denied: "This device couldn't be verified. Reload the page, or try another browser.",
  offline: "You're offline. Hearthguard will set up your household when you reconnect.",
  other: "Couldn't set up your household. Please try again.",
};

const DENIED = new Set(["permission-denied", "unauthenticated"]);
const OFFLINE = new Set(["unavailable", "auth/network-request-failed"]);

/** Sorts a household setup failure into what the user can do about it. */
export function classifyHouseholdError(
  e: unknown,
  online: boolean = typeof navigator === "undefined" ? true : navigator.onLine,
): HouseholdErrorKind {
  const { code = "", message = "" } = (e && typeof e === "object" ? e : {}) as { code?: string; message?: string };
  const text = `${code} ${message}`.toLowerCase();
  if (DENIED.has(code) || text.includes("appcheck") || text.includes("app check")) return "denied";
  if (OFFLINE.has(code) || !online) return "offline";
  return "other";
}
