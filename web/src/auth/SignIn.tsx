import { useState } from "react";
import { Navigate, useSearchParams } from "react-router";
import { GoogleAuthProvider, signInAnonymously, signInWithPopup } from "firebase/auth";
import { auth } from "../firebase/app";
import { useAuth } from "./AuthProvider";
import { safeReturnTo } from "./returnTo";

const MESSAGES: Record<string, string> = {
  "auth/popup-closed-by-user": "The sign-in window was closed before finishing.",
  "auth/cancelled-popup-request": "The sign-in window was closed before finishing.",
  "auth/popup-blocked": "The browser blocked the sign-in window. Allow pop-ups for this site and try again.",
  "auth/network-request-failed": "No network connection. Check it and try again.",
};

function describe(e: unknown): string {
  const code = (e as { code?: string })?.code;
  if (code && MESSAGES[code]) return MESSAGES[code];
  return `Sign-in failed: ${(e as { message?: string })?.message ?? String(e)}`;
}

type Props = {
  signInGoogle?: () => Promise<unknown>;
  signInGuest?: () => Promise<unknown>;
};

export function SignIn({
  signInGoogle = () => signInWithPopup(auth, new GoogleAuthProvider()),
  signInGuest = () => signInAnonymously(auth),
}: Props) {
  const { user, loading } = useAuth();
  const [params] = useSearchParams();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!loading && user) return <Navigate to={safeReturnTo(params.get("next"))} replace />;

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(describe(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="container signin">
      <h1>Hearthguard</h1>
      <p>A private home-safety monitor. Your laptop and phones watch for fire, falls and the things you care about.</p>
      <div className="stack">
        <button className="primary" disabled={busy} onClick={() => run(signInGoogle)}>
          Sign in with Google
        </button>
        <button disabled={busy} onClick={() => run(signInGuest)}>
          Continue as guest
        </button>
      </div>
      {error && <p role="alert" className="error">{error}</p>}
    </main>
  );
}
