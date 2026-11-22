import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { onAuthStateChanged, type User } from "firebase/auth";
import { auth } from "../firebase/app";
import { oncePerPage, pageRedeemDeps, redeemFromUrl } from "./signInCode";

/** `codeError`: why a hub sign-in code in the URL (P54) did not sign this page in. */
export type AuthState = { user: User | null; loading: boolean; codeError?: string | null };

const AuthContext = createContext<AuthState>({ user: null, loading: true, codeError: null });

export function useAuth(): AuthState {
  return useContext(AuthContext);
}

type Props = {
  /** Tests: a fixed state, skipping Firebase entirely. */
  value?: AuthState;
  children: ReactNode;
  /** Tests: the auth listener, the code redeemer and the current user. */
  listen?: (cb: (u: User | null) => void) => () => void;
  redeem?: () => Promise<string | null>;
  currentUser?: () => User | null;
};

const defaultListen = (cb: (u: User | null) => void) => onAuthStateChanged(auth, cb);
const defaultRedeem = oncePerPage(() => redeemFromUrl(pageRedeemDeps()));
const defaultCurrentUser = () => auth.currentUser;

/**
 * Provides the signed-in user. A `#signin=<code>` in the URL is redeemed first, and loading
 * holds until it settles, so RequireAuth can't bounce to /signin (dropping the code) meanwhile.
 */
export function AuthProvider({
  value,
  children,
  listen = defaultListen,
  redeem = defaultRedeem,
  currentUser = defaultCurrentUser,
}: Props) {
  const [user, setUser] = useState<User | null>(null);
  const [heard, setHeard] = useState(false);
  const [redeeming, setRedeeming] = useState(!value);
  const [codeError, setCodeError] = useState<string | null>(null);

  useEffect(() => {
    if (value) return;
    let live = true;
    const off = listen((u) => {
      setUser(u);
      setHeard(true);
      // Signed in after all (say with Google): the old code error no longer applies.
      if (u) setCodeError(null);
    });
    redeem().then(
      (err) => {
        if (!live) return;
        if (err) setCodeError(err);
        // The listener may not have reported the new user yet (and may still hold a guest):
        // take it from Auth directly.
        else setUser((u) => currentUser() ?? u);
        setRedeeming(false);
      },
      () => live && setRedeeming(false),
    );
    return () => {
      live = false;
      off();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per mount
  }, [value]);

  const state: AuthState = { user, loading: !heard || redeeming, codeError };
  return <AuthContext.Provider value={value ?? state}>{children}</AuthContext.Provider>;
}
