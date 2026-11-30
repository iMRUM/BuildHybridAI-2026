import { httpsCallable } from "firebase/functions";
import { functions } from "../firebase/app";

/** P118: what a test email tap ended in, as the "Your alerts" panel words it. */
export type TestEmailOutcome = "sent" | "too-soon" | "daily-limit" | "no-verified-email" | "email-off" | "offline" | "failed";

/** Sends the signed-in member one test email to their own address (server: 1 per minute, 5 per day). */
export async function sendTestEmail(hid: string): Promise<void> {
  await httpsCallable<{ hid: string }, { ok: true }>(functions, "sendTestEmail", { timeout: 30_000 })({ hid });
}

/** How long to wait after a too-soon answer: the server's retryAfterSec, else a minute. */
export function testEmailRetryAfter(e: unknown): number {
  const s = (e as { details?: { retryAfterSec?: unknown } } | null)?.details?.retryAfterSec;
  return typeof s === "number" && s > 0 ? Math.ceil(s) : 60;
}

/** The server's reason (the HttpsError message) for a failed call, or offline / failed. */
export function testEmailOutcome(e: unknown): Exclude<TestEmailOutcome, "sent"> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return "offline";
  const { code, message: raw } = (e ?? {}) as { code?: unknown; message?: unknown };
  if (typeof code !== "string") return "failed";
  // The SDK appends the HTTP status ("email-off [503]"); the reason is the first word.
  const message = typeof raw === "string" ? raw.split(" ")[0] : "";
  if (code === "functions/resource-exhausted") return message === "daily-limit" ? "daily-limit" : "too-soon";
  if (code === "functions/failed-precondition" && message === "no-verified-email") return "no-verified-email";
  if (code === "functions/unavailable") return message === "email-off" ? "email-off" : "offline";
  if (code === "functions/deadline-exceeded") return "offline";
  return "failed";
}
