import { getRedirectResult, GoogleAuthProvider, signInWithPopup, signInWithRedirect } from "firebase/auth";
import { auth } from "../firebase/app";

// SPIKE (P54, throwaway): `?redirect=1` in the URL switches to a full-page redirect sign-in.
const spikeRedirect = () => new URLSearchParams(window.location.search).get("redirect") === "1";

/** The app's one Google sign-in: a popup, replacing any current (guest) session. */
export const signInWithGoogle = () =>
  spikeRedirect() ? signInWithRedirect(auth, new GoogleAuthProvider()) : signInWithPopup(auth, new GoogleAuthProvider());

/** SPIKE (P54): the outcome of a redirect sign-in, for the test page to show. */
export async function spikeRedirectOutcome(): Promise<string | null> {
  try {
    const r = await getRedirectResult(auth);
    return r ? `redirect ok: ${r.user.email}` : null;
  } catch (e) {
    const err = e as { code?: string; message?: string };
    return `redirect error: ${err.code ?? ""} ${err.message ?? String(e)}`;
  }
}

const MESSAGES: Record<string, string> = {
  "auth/popup-closed-by-user": "The sign-in window was closed before finishing.",
  "auth/cancelled-popup-request": "The sign-in window was closed before finishing.",
  "auth/popup-blocked": "The browser blocked the sign-in window. Allow pop-ups for this site and try again.",
  "auth/network-request-failed": "No network connection. Check it and try again.",
};

/** A plain sentence for a failed sign-in. */
export function describeSignInError(e: unknown): string {
  const code = (e as { code?: string })?.code;
  if (code && MESSAGES[code]) return MESSAGES[code];
  return `Sign-in failed: ${(e as { message?: string })?.message ?? String(e)}`;
}
