import { useEffect, useState, useSyncExternalStore } from "react";
import type { User } from "firebase/auth";
import { db } from "../firebase/app";
import { ensureProfile, resolveHousehold, watchHousehold, type Household } from "./household";
import { expireDemo } from "../demo/useDemo";
import { classifyHouseholdError, type HouseholdErrorKind } from "./errors";

export type HouseholdState =
  | { status: "loading" }
  | { status: "ready"; household: Household }
  | { status: "error"; kind: HouseholdErrorKind; message: string };

const LOADING: HouseholdState = { status: "loading" };

// One retry signal for the whole app: the header's Retry re-runs the household
// setup in every screen that shows it (header, hub, debug screens), not just one.
let attempt = 0;
const listeners = new Set<() => void>();

/** Re-runs `ensureHousehold` in every mounted `useHousehold`, without a page reload. */
export function retryHousehold(): void {
  attempt += 1;
  for (const l of listeners) l();
}

// Coming back online retries by itself, as the offline message promises.
const onOnline = () => retryHousehold();

function subscribe(l: () => void) {
  if (listeners.size === 0) window.addEventListener("online", onOnline);
  listeners.add(l);
  return () => {
    listeners.delete(l);
    if (listeners.size === 0) window.removeEventListener("online", onOnline);
  };
}
const getAttempt = () => attempt;

function messageOf(e: unknown): string {
  if (e instanceof Error) return e.message;
  const m = (e as { message?: unknown } | null)?.message;
  return typeof m === "string" ? m : String(e);
}

export function useHousehold(user: User | null): HouseholdState {
  // The state remembers which uid and attempt it belongs to, so a render for a new
  // user (or a retry) never shows the previous result, even before the effect runs.
  const [entry, setEntry] = useState<{ uid: string; attempt: number; state: HouseholdState } | null>(null);
  const tries = useSyncExternalStore(subscribe, getAttempt);
  const uid = user?.uid;
  const isAnonymous = user?.isAnonymous ?? false;
  const displayName = user?.displayName ?? null;

  useEffect(() => {
    if (!uid) return;
    let current = true; // ignore results that arrive after the user changed or a retry began
    let stop: (() => void) | null = null;
    resolveHousehold(db, { uid, isAnonymous }).then(
      (household) => {
        if (!current) return;
        setEntry({ uid, attempt: tries, state: { status: "ready", household } });
        // Live from here on (P43): role, members and settings follow the doc; losing it resolves again.
        stop = watchHousehold(db, household.id, uid, (h, gone) => {
          if (!current) return;
          if (h) setEntry({ uid, attempt: tries, state: { status: "ready", household: h } });
          // P82: a guest's own household is only deleted by the nightly sweep; recreating it would leave an
          // empty hub. Say the demo expired instead. A denied listener (e.g. App Check) just resolves again.
          else if (gone && isAnonymous && household.id === uid) void expireDemo(uid);
          else retryHousehold();
        });
        ensureProfile(db, household.id, { uid, displayName, isAnonymous }).catch((e: unknown) =>
          console.warn("ensureProfile failed", e),
        );
      },
      (e: unknown) =>
        current &&
        setEntry({
          uid,
          attempt: tries,
          state: { status: "error", kind: classifyHouseholdError(e), message: messageOf(e) },
        }),
    );
    return () => {
      current = false;
      stop?.();
    };
  }, [uid, isAnonymous, displayName, tries]);

  return uid && entry?.uid === uid && entry.attempt === tries ? entry.state : LOADING;
}
