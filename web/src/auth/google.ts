import { GoogleAuthProvider, signInWithPopup } from "firebase/auth";
import { auth } from "../firebase/app";

/**
 * The app's one Google sign-in: a popup, replacing any current (guest) session. A redirect does
 * not help when Chrome holds another Google account (P54 spike, 2026-11-22): the hub's
 * sign-in QR covers that case.
 */
export const signInWithGoogle = () => signInWithPopup(auth, new GoogleAuthProvider());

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
