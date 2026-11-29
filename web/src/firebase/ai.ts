// The one way the app reaches Firebase AI Logic. Every call uses the standard App Check token (cached, about an
// hour), not a limited-use token per call: on a busy hub (P87's 14 demo cameras) a burst of limited-use exchanges
// got a reCAPTCHA 403, and App Check then refused every call from the page for 24 h (appCheck/throttled), so each
// cloud double-check failed open. Replay protection for AI Logic is off in the App Check console to match
// (owner, 2026-11-29); Basic enforcement stays on, and the daily caps still bound use.
import { getAI, GoogleAIBackend, type AI } from "firebase/ai";
import type { FirebaseApp } from "firebase/app";

export function aiOptions(): { backend: GoogleAIBackend; useLimitedUseAppCheckTokens: boolean } {
  return { backend: new GoogleAIBackend(), useLimitedUseAppCheckTokens: false };
}

export function appAI(app: FirebaseApp): AI {
  return getAI(app, aiOptions());
}
