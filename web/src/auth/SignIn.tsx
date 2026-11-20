import { useState } from "react";
import { Navigate, useSearchParams } from "react-router";
import { signInAnonymously } from "firebase/auth";
import { auth } from "../firebase/app";
import { useAuth } from "./AuthProvider";
import { describeSignInError, signInWithGoogle } from "./google";
import { safeReturnTo } from "./returnTo";
import { Mark } from "../ui/shell/Mark";

type Props = {
  signInGoogle?: () => Promise<unknown>;
  signInGuest?: () => Promise<unknown>;
};

export function SignIn({
  signInGoogle = signInWithGoogle,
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
      setError(describeSignInError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="container">
      <div className="card signin">
        <h1 className="brand">
          <Mark />
          Hearthguard
        </h1>
        <p>A private home-safety monitor. Your laptop and phones watch for fire, falls and the things you care about.</p>
        <div className="stack">
        <button className="primary" disabled={busy} onClick={() => run(signInGoogle)}>
          Sign in with Google
        </button>
        <button disabled={busy} onClick={() => run(signInGuest)}>
          Continue as guest
        </button>
        </div>
        {error && (
          <p role="alert" className="banner error">
            {error}
          </p>
        )}
      </div>
    </main>
  );
}
