import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { useAuth } from "../../auth/AuthProvider";
import { signInPath } from "../../auth/returnTo";
import {
  acceptInvite,
  MEMBER_ERROR_TEXT,
  memberErrorCode,
  previewInvite,
  type MemberErrorKey,
} from "../../household/members";
import { retryHousehold } from "../../household/useHousehold";
import "./household.css";

export type JoinDeps = {
  preview?: typeof previewInvite;
  accept?: typeof acceptInvite;
  navigate?: (to: string) => void;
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
  const location = useLocation();
  const routerNavigate = useNavigate();
  const navigate = deps.navigate ?? routerNavigate;
  const preview = deps.preview ?? previewInvite;
  const accept = deps.accept ?? acceptInvite;
  const anonymous = !user || user.isAnonymous;
  const [view, setView] = useState<View>({ kind: "loading" });
  const [busy, setBusy] = useState(false);
  const [acceptError, setAcceptError] = useState<MemberErrorKey | null>(null);
  const [attempt, setAttempt] = useState(0);
  const accepting = useRef(false);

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
    return (
      <section className="join">
        <p>Sign in with Google to accept</p>
        <Link className="button" to={signInPath(location.pathname + location.search)}>
          Sign in
        </Link>
      </section>
    );
  }

  async function onAccept() {
    if (accepting.current) return;
    accepting.current = true;
    setBusy(true);
    setAcceptError(null);
    try {
      await accept(hid, inviteId);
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

  if (view.kind === "loading") return <p className="muted">Checking the invite…</p>;

  if (view.kind === "error") {
    return (
      <section className="join">
        <p role="alert">{MEMBER_ERROR_TEXT[view.code]}</p>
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
    <section className="join">
      <p>{`Join ${view.ownerName}'s household as a backup contact? You'll get an alert if nobody responds to a critical alarm.`}</p>
      {acceptError && <p role="alert">{MEMBER_ERROR_TEXT[acceptError]}</p>}
      <div className="join-buttons">
        <button type="button" disabled={busy} onClick={onAccept}>
          Accept
        </button>
        <button type="button" disabled={busy} onClick={() => navigate("/")}>
          Not now
        </button>
      </div>
    </section>
  );
}
