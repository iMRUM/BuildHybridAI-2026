import { useEffect, useState } from "react";
import type { User } from "firebase/auth";
import { db } from "../firebase/app";
import { ensureHousehold, type Household } from "./household";

export type HouseholdState =
  | { status: "loading" }
  | { status: "ready"; household: Household }
  | { status: "error"; message: string };

const LOADING: HouseholdState = { status: "loading" };

export function useHousehold(user: User | null): HouseholdState {
  // The state remembers which uid it belongs to, so a render for a new user never
  // shows the previous user's household, even before the effect runs.
  const [entry, setEntry] = useState<{ uid: string; state: HouseholdState } | null>(null);
  const uid = user?.uid;
  const isAnonymous = user?.isAnonymous ?? false;

  useEffect(() => {
    if (!uid) return;
    let current = true; // ignore results that arrive after the user changed
    ensureHousehold(db, { uid, isAnonymous }).then(
      (household) => current && setEntry({ uid, state: { status: "ready", household } }),
      (e: unknown) =>
        current && setEntry({ uid, state: { status: "error", message: e instanceof Error ? e.message : String(e) } }),
    );
    return () => {
      current = false;
    };
  }, [uid, isAnonymous]);

  return uid && entry?.uid === uid ? entry.state : LOADING;
}
