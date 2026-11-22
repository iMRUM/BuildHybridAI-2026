import { useEffect, useState } from "react";
import { Navigate, useSearchParams } from "react-router";
import { signInAnonymously } from "firebase/auth";
import { auth } from "../firebase/app";
import { useAuth } from "./AuthProvider";
import { describeSignInError, signInWithGoogle, spikeRedirectOutcome } from "./google";
import { safeReturnTo } from "./returnTo";
import { Mark } from "../ui/shell/Mark";
import { FirstScreenFooter, type FirstScreenFooterAction } from "../ui/shell/FirstScreenFooter";

type Props = {
  signInGoogle?: () => Promise<unknown>;
  signInGuest?: () => Promise<unknown>;
  /** The "Try the demo" action (P14). Without it the footer stays empty. */
  demo?: FirstScreenFooterAction;
};

export function SignIn({
  signInGoogle = signInWithGoogle,
  signInGuest = () => signInAnonymously(auth),
  demo,
}: Props) {
  const { user, loading, codeError } = useAuth();
  const [params] = useSearchParams();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // SPIKE (P54): show what a redirect sign-in returned.
  useEffect(() => {
    void spikeRedirectOutcome().then((o) => o && setError(o));
  }, []);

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
    <main className="container signin">
      <section className="first-screen">
        <Mark size={64} className="first-mark" />
        <h1 translate="no">Hearthguard</h1>
        <p className="signin-pitch">
          A private home-safety monitor. Your laptop and phones watch for fire, falls and the things you care about.
        </p>
        <div className="stack">
          <button className="primary block" disabled={busy} onClick={() => run(signInGoogle)}>
            Sign in with Google
          </button>
          <button className="block" disabled={busy} onClick={() => run(signInGuest)}>
            Continue as guest
          </button>
        </div>
        {(error ?? codeError) && (
          <p role="alert" className="banner error">
            {error ?? codeError}
          </p>
        )}
        <FirstScreenFooter action={demo} />
      </section>
    </main>
  );
}
