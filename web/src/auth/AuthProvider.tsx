import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { onAuthStateChanged, type User } from "firebase/auth";
import { auth } from "../firebase/app";

export type AuthState = { user: User | null; loading: boolean };

const AuthContext = createContext<AuthState>({ user: null, loading: true });

export function useAuth(): AuthState {
  return useContext(AuthContext);
}

/** Provides the signed-in user. Pass `value` (tests) to skip the Firebase listener. */
export function AuthProvider({ value, children }: { value?: AuthState; children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ user: null, loading: true });

  useEffect(() => {
    if (value) return;
    return onAuthStateChanged(auth, (user) => setState({ user, loading: false }));
  }, [value]);

  return <AuthContext.Provider value={value ?? state}>{children}</AuthContext.Provider>;
}
