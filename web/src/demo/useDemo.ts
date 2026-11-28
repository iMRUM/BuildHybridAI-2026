// P14: "Try the demo" and "Restart the demo": a guest sign-in, then that guest's own household
// seeded with the demo, then the hub.
import { useState, useSyncExternalStore } from "react";
import { useNavigate } from "react-router";
import { signInAnonymously, signOut as fbSignOut } from "firebase/auth";
import { auth, db } from "../firebase/app";
import { ensureHousehold } from "../household/household";
import { setLastMode } from "../modes";
import type { FirstScreenFooterAction } from "../ui/shell/FirstScreenFooter";
import { seedDemo } from "./seed";

type Guest = { uid: string; isAnonymous: boolean };
export type DemoDeps = {
  signIn(): Promise<Guest>;
  signOut(): Promise<void>;
  seed(user: Guest): Promise<void>;
};

const defaultDeps: DemoDeps = {
  signIn: async () => (await signInAnonymously(auth)).user,
  signOut: () => fbSignOut(auth),
  seed: async (user) => {
    await ensureHousehold(db, user);
    await seedDemo(db, user.uid);
  },
};

// Whether a demo start is under way anywhere on the page. A restart signs out first, which
// sends the page to /signin; SignIn reads this to wait instead of bouncing the new guest away.
let running = 0;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));
export function useDemoRunning(): boolean {
  return useSyncExternalStore(subscribe, () => running > 0);
}

/** Signs in a guest (a fresh one when restarting) and seeds their household. */
export async function startDemo(restart: boolean, deps: DemoDeps = defaultDeps): Promise<void> {
  running++;
  notify();
  try {
    if (restart) await deps.signOut();
    const user = await deps.signIn();
    await deps.seed(user);
    setLastMode("hub");
  } finally {
    running--;
    notify();
  }
}

export function demoErrorMessage(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  return `Couldn't start the demo (${m}). Check the connection and try again.`;
}

/** The footer action for the mode picker: a fresh guest and demo, then a full load of the hub. */
export function useRestartDemoAction(start: (restart: boolean) => Promise<void> = startDemo): {
  action: FirstScreenFooterAction;
  error: string | null;
} {
  const busy = useDemoRunning();
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();
  return {
    error,
    action: {
      label: "Restart the demo",
      busy,
      onClick: () => {
        setError(null);
        start(true).then(
          // Signing out unmounted this screen; a full load starts the hub clean on the new guest.
          () => (typeof window !== "undefined" ? window.location.assign("/hub") : navigate("/hub")),
          (e: unknown) => setError(demoErrorMessage(e)),
        );
      },
    },
  };
}
