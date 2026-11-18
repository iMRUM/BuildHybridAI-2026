import { useEffect, useState } from "react";
import type { User } from "firebase/auth";
import { db } from "../firebase/app";
import { ensureHousehold, type Household } from "./household";

export type HouseholdState =
  | { status: "loading" }
  | { status: "ready"; household: Household }
  | { status: "error"; message: string };

export function useHousehold(user: User | null): HouseholdState {
  const [state, setState] = useState<HouseholdState>({ status: "loading" });
  const uid = user?.uid;
  const isAnonymous = user?.isAnonymous ?? false;

  useEffect(() => {
    if (!uid) return;
    let current = true; // ignore results that arrive after the user changed
    setState({ status: "loading" });
    ensureHousehold(db, { uid, isAnonymous }).then(
      (household) => current && setState({ status: "ready", household }),
      (e: unknown) => current && setState({ status: "error", message: e instanceof Error ? e.message : String(e) }),
    );
    return () => {
      current = false;
    };
  }, [uid, isAnonymous]);

  return state;
}
