// P14, P87: "Try the demo" and "Restart the demo": a guest sign-in and that guest's own household, then the
// demo camera picker, which seeds the cameras the guest picks.
import { useSyncExternalStore } from "react";
import { useNavigate } from "react-router";
import { signInAnonymously, signOut as fbSignOut } from "firebase/auth";
import { auth, db } from "../firebase/app";
import { ensureHousehold } from "../household/household";
import { setLastMode } from "../modes";
import type { FirstScreenFooterAction } from "../ui/shell/FirstScreenFooter";

type Guest = { uid: string; isAnonymous: boolean };
export type DemoDeps = {
  signIn(): Promise<Guest>;
  signOut(): Promise<void>;
  /** Makes the guest's household; the camera picker seeds it (P87). */
  prepare(user: Guest): Promise<void>;
};

const defaultDeps: DemoDeps = {
  signIn: async () => (await signInAnonymously(auth)).user,
  signOut: () => fbSignOut(auth),
  prepare: async (user) => {
    await ensureHousehold(db, user);
  },
};

// Whether a demo start is under way anywhere on the page, and why the last one failed. A restart
// signs out first, which sends the page to /signin; SignIn reads both to wait (or show the error)
// instead of bouncing the new guest away.
let running = 0;
let lastError: string | null = null;
let expired = false;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));
export function useDemoRunning(): boolean {
  return useSyncExternalStore(subscribe, () => running > 0);
}
/** Why the last demo start failed, until the next start or clearDemoError(). */
export function demoError(): string | null {
  return lastError;
}
export function useDemoError(): string | null {
  return useSyncExternalStore(subscribe, demoError);
}
export function clearDemoError(): void {
  if (lastError === null) return;
  lastError = null;
  notify();
}

/** P82: whether the nightly sweep removed this tab's guest household, until the next demo starts. */
export function demoExpired(): boolean {
  return expired;
}
export function useDemoExpired(): boolean {
  return useSyncExternalStore(subscribe, demoExpired);
}
/** Anyone signed in again: the notice belonged to the guest that was swept. */
export function clearDemoExpired(): void {
  if (!expired) return;
  expired = false;
  notify();
}

export type ExpireDeps = { currentUid(): string | null | undefined; signOut(): Promise<void> };
const defaultExpireDeps: ExpireDeps = { currentUid: () => auth.currentUser?.uid, signOut: () => fbSignOut(auth) };

/**
 * P82: the guest `sweptUid`'s household was swept (guest households last 24 h). Remember why, then
 * sign that guest out (their Auth user is already gone), so SignIn says the demo expired next to
 * "Try the demo". P104: only for that guest. With nobody signed in (a restart signed them out) the
 * notice still shows; with someone else signed in (the restart's new guest, an owner) it does nothing.
 */
export async function expireDemo(sweptUid: string, deps: ExpireDeps = defaultExpireDeps): Promise<void> {
  const current = deps.currentUid();
  if (current && current !== sweptUid) return;
  expired = true;
  notify();
  if (current !== sweptUid) return;
  try {
    await deps.signOut();
  } catch (e) {
    console.warn("expireDemo: sign-out failed", e);
  }
}

/** Signs in a guest (a fresh one when restarting) and makes their household. */
export async function startDemo(restart: boolean, deps: DemoDeps = defaultDeps): Promise<void> {
  running++;
  lastError = null;
  expired = false;
  notify();
  try {
    if (restart) await deps.signOut();
    const user = await deps.signIn();
    await deps.prepare(user);
    setLastMode("hub");
  } catch (e) {
    lastError = demoErrorMessage(e);
    throw e;
  } finally {
    running--;
    notify();
  }
}

export function demoErrorMessage(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  return `Couldn't start the demo (${m}). Check the connection and try again.`;
}

/** The footer action for the mode picker: a fresh guest, then a full load of the camera picker. */
export function useRestartDemoAction(start: (restart: boolean) => Promise<void> = startDemo): {
  action: FirstScreenFooterAction;
  error: string | null;
} {
  const busy = useDemoRunning();
  const error = useDemoError();
  const navigate = useNavigate();
  return {
    error,
    action: {
      label: "Restart the demo",
      busy,
      onClick: () => {
        start(true).then(
          // Signing out unmounted this screen; a full load starts the picker clean on the new guest.
          () => (typeof window !== "undefined" ? window.location.assign("/demo/cameras") : navigate("/demo/cameras")),
          // startDemo keeps the message in the store; SignIn (where the sign-out sent us) shows it.
          () => {},
        );
      },
    },
  };
}
