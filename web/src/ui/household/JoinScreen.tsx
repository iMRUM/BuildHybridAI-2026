import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { useAuth } from "../../auth/AuthProvider";
import { describeSignInError, signInWithGoogle } from "../../auth/google";
import { SignInHint, useSignInHint } from "../../auth/SignInHint";
import {
  acceptInvite,
  MEMBER_ERROR_TEXT,
  memberErrorCode,
  previewInvite,
  type MemberErrorKey,
} from "../../household/members";
import { retryHousehold } from "../../household/useHousehold";
import { Loading } from "../shell/states";
import { PaintedScreen } from "../shell/PaintedScreen";
import { Mark } from "../shell/Mark";
import "./household.css";
import { JoinArt } from "../art/lineArt";
import { playUiSound } from "../uiSounds";

export type JoinDeps = {
  preview?: typeof previewInvite;
  accept?: typeof acceptInvite;
  navigate?: (to: string) => void;
  signInWithGoogle?: () => Promise<unknown>;
};

type View =
  | { kind: "loading" }
  | { kind: "open"; ownerName: string }
  | { kind: "error"; code: MemberErrorKey; retryPreview?: boolean };

const PREVIEW_ERROR = {
  expired: "invite-expired",
  used: "invite-used",
  revoked: "invite-revoked",
  missing: "invite-missing",
  owner: "is-owner",
} as const;

const TRANSIENT = new Set<MemberErrorKey>(["offline", "other", "bad-request"]);

/** The page an invite link opens: preview the invite, then accept or decline. */
export function JoinScreen({ deps = {} }: { deps?: JoinDeps }) {
  const { user } = useAuth();
  const { hid = "", inviteId = "" } = useParams();
  const routerNavigate = useNavigate();
  const navigate = deps.navigate ?? routerNavigate;
  const preview = deps.preview ?? previewInvite;
  const accept = deps.accept ?? acceptInvite;
  const googleSignIn = deps.signInWithGoogle ?? signInWithGoogle;
  const anonymous = !user || user.isAnonymous;
  const [view, setView] = useState<View>({ kind: "loading" });
  const [busy, setBusy] = useState(false);
  const [acceptError, setAcceptError] = useState<MemberErrorKey | null>(null);
  const [attempt, setAttempt] = useState(0);
  const accepting = useRef(false);
  const [signingIn, setSigningIn] = useState(false);
  const [signInError, setSignInError] = useState<string | null>(null);
  const { hint, watch } = useSignInHint();

  useEffect(() => {
    if (anonymous) return;
    let live = true;
    setView({ kind: "loading" });
    preview(hid, inviteId).then(
      (p) => {
        if (!live) return;
        if (p.state === "member") {
          // Already joined (for example, reopening a used link): same as accepting twice.
          retryHousehold();
          navigate("/alerts");
          return;
        }
        setView(p.state === "open" ? { kind: "open", ownerName: p.ownerName } : { kind: "error", code: PREVIEW_ERROR[p.state] });
      },
      (e) => live && setView({ kind: "error", code: memberErrorCode(e), retryPreview: true }),
    );
    return () => {
      live = false;
    };
  }, [anonymous, hid, inviteId, preview, attempt]);

  if (anonymous) {
    // Sign in right here: /signin would see a signed-in guest and bounce straight back.
    // Once the Google user replaces the guest, this screen re-renders and previews.
    const onSignIn = async () => {
      setSigningIn(true);
      setSignInError(null);
      try {
        await watch(googleSignIn());
      } catch (e) {
        setSignInError(describeSignInError(e));
      } finally {
        setSigningIn(false);
      }
    };
    return (
      <PaintedScreen className="join-painted">
        <h1 className="painted-title">
          <Mark size={32} />
          You're invited to a household
        </h1>
        <p className="signin-pitch">
          As a backup contact you'll get a critical alert — a fire, a fall — if nobody at home answers it in time.
        </p>
        <button type="button" className="primary block" disabled={signingIn} onClick={onSignIn}>
          Sign in with Google to accept
        </button>
        {signInError && <p role="alert" className="banner error">{signInError}</p>}
        {/* An invitee signs in as themselves: the owner's hub QR would sign them in as the owner. */}
        {hint && <SignInHint url={location.href} qr={false} />}
      </PaintedScreen>
    );
  }

  async function onAccept() {
    if (accepting.current) return;
    accepting.current = true;
    setBusy(true);
    setAcceptError(null);
    try {
      await accept(hid, inviteId);
      playUiSound("phone-joined");
      retryHousehold();
      navigate("/alerts");
    } catch (e) {
      const code = memberErrorCode(e);
      if (code === "already-member") {
        retryHousehold();
        navigate("/alerts");
        return;
      }
      accepting.current = false;
      setBusy(false);
      if (TRANSIENT.has(code)) setAcceptError(code);
      else setView({ kind: "error", code });
    }
  }

  if (view.kind === "loading") return <Loading label="Checking the invite…" />;

  if (view.kind === "error") {
    return (
      <section className="join panel">
        <Mark size={40} />
        <p role="alert" className="banner error">{MEMBER_ERROR_TEXT[view.code]}</p>
        {view.code === "in-another-household" && <Link to="/household">Go to your household</Link>}
        {view.retryPreview && (
          <button type="button" onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </button>
        )}
        <button type="button" onClick={() => navigate("/")}>
          Back
        </button>
      </section>
    );
  }

  return (
    <section className="join panel">
      <Mark size={40} />
      <JoinArt />
      <h1>{`Join ${view.ownerName}'s household?`}</h1>
      <p>As a backup contact, you'll get an alert if nobody responds to a critical alarm.</p>
      {acceptError && <p role="alert" className="banner error">{MEMBER_ERROR_TEXT[acceptError]}</p>}
      <div className="join-buttons">
        <button type="button" className="primary" disabled={busy} onClick={onAccept}>
          Accept
        </button>
        <button type="button" disabled={busy} onClick={() => navigate("/")}>
          Not now
        </button>
      </div>
    </section>
  );
}
