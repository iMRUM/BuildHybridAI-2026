import { useEffect, useState } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router";
import { useAuth } from "./AuthProvider";
import { describeSignInError, signInWithGoogle } from "./google";
import { SignInHint, useSignInHint } from "./SignInHint";
import { safeReturnTo } from "./returnTo";
import { Mark } from "../ui/shell/Mark";
import { FirstScreenFooter } from "../ui/shell/FirstScreenFooter";
import { sharedPlayer } from "../actions/player";
import { clearDemoError, clearDemoExpired, demoErrorMessage, startDemo as defaultStartDemo, useDemoError, useDemoExpired, useDemoRunning } from "../demo/useDemo";
import { PaintedScreen } from "../ui/shell/PaintedScreen";

type Props = {
  signInGoogle?: () => Promise<unknown>;
  /** P14: signs in a guest and seeds their demo household (tests pass a fake). */
  startDemo?: (restart: boolean) => Promise<void>;
  /** Runs inside the demo click (a user gesture), so the hub can play alarms without another click. */
  unlockSound?: () => void;
};

export function SignIn({
  signInGoogle = signInWithGoogle,
  startDemo = defaultStartDemo,
  unlockSound = () => void sharedPlayer().unlock().catch(() => {}),
}: Props) {
  const { user, loading, codeError } = useAuth();
  const [params] = useSearchParams();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { hint, watch } = useSignInHint();
  const navigate = useNavigate();
  // A guest exists before their demo household is seeded: wait, or the hub opens empty.
  const demoRunning = useDemoRunning();
  // A failed demo can leave a signed-in guest with a half-seeded household: stay and say why.
  const demoFailed = useDemoError();
  const [demoBusy, setDemoBusy] = useState(false);
  // P82: the nightly cleanup removed this tab's demo household and signed the guest out.
  const demoExpired = useDemoExpired();
  // Anyone signed in (Google, a code, a new guest) ends it, so a later sign-out does not show it again.
  useEffect(() => {
    if (user) clearDemoExpired();
  }, [user]);

  if (!loading && user && !demoBusy && !demoRunning && !demoFailed) return <Navigate to={safeReturnTo(params.get("next"))} replace />;

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    clearDemoError();
    try {
      await fn();
    } catch (e) {
      setError(describeSignInError(e));
    } finally {
      setBusy(false);
    }
  };

  const tryDemo = async () => {
    unlockSound();
    setDemoBusy(true);
    setError(null);
    try {
      await startDemo(false);
      // Stay busy: navigation may land after a re-render, and an idle SignIn with a user would
      // redirect to the picker first.
      navigate("/demo/cameras", { replace: true });
    } catch (e) {
      setError(demoErrorMessage(e));
      setDemoBusy(false);
    }
  };
  const anyBusy = busy || demoBusy || demoRunning;

  return (
    <main className="signin">
      <PaintedScreen>
        <h1 className="painted-title" translate="no">
          <Mark size={40} />
          Hearthguard
        </h1>
        <p className="signin-pitch">
          Turn any phone into a camera and tell it what to watch for. A private AI camera for any place you care about.
        </p>
        <div className="stack">
          <button className="primary block" disabled={anyBusy} onClick={() => run(() => watch(signInGoogle()))}>
            Sign in with Google
          </button>
        </div>
        {(error ?? demoFailed ?? codeError) && (
          <p role="alert" className="banner error">
            {error ?? demoFailed ?? codeError}
          </p>
        )}
        {demoExpired && !(error ?? demoFailed ?? codeError) && (
          <p role="status" className="banner info">
            Your demo has ended. Demos are cleared after 24 hours, so choose Try the demo to start a new one.
          </p>
        )}
        {hint && <SignInHint url={location.href} />}
        <FirstScreenFooter
          action={{ label: demoBusy || demoRunning ? "Starting the demo…" : "Try the demo", onClick: tryDemo, busy: anyBusy }}
        />
      </PaintedScreen>
    </main>
  );
}
