import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import QRCode from "qrcode";
import { useAuth } from "../../auth/AuthProvider";
import { db } from "../../firebase/app";
import { updateSettings } from "../../household/household";
import { HouseholdError } from "../../household/HouseholdError";
import { Empty, ErrorState, Loading } from "../shell/states";
import {
  createInvite,
  inviteLink,
  MEMBER_ERROR_TEXT,
  memberErrorCode,
  removeMember,
  revokeInvite,
  setMemberRole,
  watchInvites,
  watchProfiles,
  type InviteDoc,
  type ProfileDoc,
} from "../../household/members";
import { retryHousehold, useHousehold } from "../../household/useHousehold";
import { useDeferredAction } from "./useDeferredAction";
import "./household.css";

export type HouseholdDeps = {
  watchProfiles?: typeof watchProfiles;
  watchInvites?: typeof watchInvites;
  createInvite?: typeof createInvite;
  revokeInvite?: typeof revokeInvite;
  setMemberRole?: typeof setMemberRole;
  removeMember?: typeof removeMember;
  updateSettings?: (hid: string, patch: { escalateAfterSec: number }) => Promise<void>;
  toDataURL?: (text: string) => Promise<string>;
  navigate?: (to: string) => void;
  origin?: string;
  now?: () => number;
  /** How long Remove and Revoke wait with an Undo (P43). */
  undoMs?: number;
};

const ROLE_TEXT = { primary: "Primary", secondary: "Backup" } as const;
const MIN_SEC = 15;
const MAX_SEC = 600;

/** The household: members and roles, invites, and the escalation delay. */
export function HouseholdScreen({ deps = {} }: { deps?: HouseholdDeps }) {
  const { user } = useAuth();
  const state = useHousehold(user);
  const routerNavigate = useNavigate();
  const navigate = deps.navigate ?? routerNavigate;
  const now = deps.now ?? Date.now;
  const origin = deps.origin ?? window.location.origin;
  const toDataURL = deps.toDataURL ?? ((t: string) => QRCode.toDataURL(t));

  const [profiles, setProfiles] = useState<ProfileDoc[]>([]);
  const [invites, setInvites] = useState<InviteDoc[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<{ inviteId: string; url: string; qr: string | null } | null>(null);
  const [copied, setCopied] = useState(false);
  const [delay, setDelay] = useState<string | null>(null);
  const [delayError, setDelayError] = useState(false);
  const undoable = useDeferredAction(deps.undoMs ?? 8000);
  const hidden = undoable.pending?.id ?? null;

  const hid = state.status === "ready" ? state.household.id : null;
  const isPrimary = state.status === "ready" && state.household.myRole === "primary";
  const anonymous = !user || user.isAnonymous;

  const watchP = deps.watchProfiles ?? watchProfiles;
  const watchI = deps.watchInvites ?? watchInvites;

  useEffect(() => {
    if (!hid || anonymous) return;
    return watchP(
      db,
      hid,
      (p) => {
        setProfiles(p);
        setError((e) => (e === MEMBER_ERROR_TEXT.other ? null : e));
      },
      () => setError(MEMBER_ERROR_TEXT.other),
    );
  }, [hid, anonymous, watchP]);

  // Members come from the one-time household read; a profile for a uid not in it means
  // someone joined while this screen is open. Refresh the household once per such uid.
  const members = state.status === "ready" ? state.household.members : null;
  const refreshedFor = useRef(new Set<string>());
  useEffect(() => {
    if (!members) return;
    const fresh = profiles.filter((p) => !Object.hasOwn(members, p.uid) && !refreshedFor.current.has(p.uid));
    if (fresh.length === 0) return;
    for (const p of fresh) refreshedFor.current.add(p.uid);
    retryHousehold();
  }, [profiles, members]);

  useEffect(() => {
    if (!hid || anonymous || !isPrimary) return;
    return watchI(
      db,
      hid,
      (i) => {
        setInvites(i);
        setError((e) => (e === MEMBER_ERROR_TEXT.other ? null : e));
      },
      () => setError(MEMBER_ERROR_TEXT.other),
    );
  }, [hid, anonymous, isPrimary, watchI]);

  if (anonymous)
    return (
      <section className="household">
        <h1>Household</h1>
        <Empty
          title="Sign in with Google to add a backup contact."
          hint="A backup contact gets a critical alert when nobody here answers it in time. Guests can watch and get alerts, but can't invite anyone."
        />
      </section>
    );
  if (state.status === "error") return <HouseholdError state={state} />;
  if (state.status === "loading") return <Loading label="Loading household…" />;

  const household = state.household;
  const uid = user.uid;
  const isOwner = household.ownerUid === uid;

  async function run(action: () => Promise<unknown>, after?: () => void): Promise<boolean> {
    setBusy(true);
    setError(null);
    try {
      await action();
      after?.();
      return true;
    } catch (e) {
      setError(MEMBER_ERROR_TEXT[memberErrorCode(e)]);
      return false;
    } finally {
      setBusy(false);
    }
  }

  const onInvite = () =>
    run(async () => {
      const r = await (deps.createInvite ?? createInvite)(household.id);
      const url = inviteLink(origin, household.id, r.inviteId);
      setCopied(false);
      setLink({ inviteId: r.inviteId, url, qr: null });
      try {
        const qr = await toDataURL(url);
        setLink((l) => (l?.inviteId === r.inviteId ? { ...l, qr } : l));
      } catch {
        // The link alone still works; the QR code is a convenience.
      }
    });

  const onCopy = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link.url);
      setCopied(true);
    } catch {
      setError("Couldn't copy. Select the link and copy it by hand.");
    }
  };

  const onDelayBlur = async () => {
    if (delay === null) return;
    const n = Number(delay);
    if (delay.trim() === "" || !Number.isInteger(n) || n < MIN_SEC || n > MAX_SEC) {
      setDelayError(true);
      return;
    }
    setDelayError(false);
    if (n === household.settings.escalateAfterSec) {
      setDelay(null);
      return;
    }
    // After saving, the input follows the stored value again (no sticky draft).
    await run(() => (deps.updateSettings ?? ((h, p) => updateSettings(db, h, p)))(household.id, { escalateAfterSec: n }), () => setDelay(null));
  };

  const openInvites = invites.filter(
    (i) => !i.usedBy && !i.revoked && i.expiresAt !== null && i.expiresAt.toMillis() > now(),
  );
  const nameOf = (id: string) => profiles.find((p) => p.uid === id)?.displayName || "Unnamed member";
  const memberIds = Object.keys(household.members);

  return (
    <section className="household">
      <h1>Household</h1>
      {error && <ErrorState message={error} />}
      {undoable.pending && (
        <p className="banner info undo-toast" role="status">
          {undoable.pending.label}{" "}
          <button type="button" className="compact" onClick={undoable.undo}>
            Undo
          </button>
        </p>
      )}
      <section className="panel" aria-labelledby="hh-members">
        <h2 id="hh-members">Members</h2>
        <ul className="members">
          {memberIds.filter((id) => id !== hidden).map((id) => {
            const role = household.members[id];
            return (
              <li key={id}>
                <span className="member-name">{nameOf(id)}</span> <span className="pill">{ROLE_TEXT[role]}</span>
                {isOwner && id !== uid && (
                  <>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        run(
                          () => (deps.setMemberRole ?? setMemberRole)(household.id, id, role === "primary" ? "secondary" : "primary"),
                          retryHousehold,
                        )
                      }
                    >
                      {role === "primary" ? "Make secondary" : "Make primary"}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        undoable.schedule(id, `Removed ${nameOf(id)}.`, () =>
                          run(() => (deps.removeMember ?? removeMember)(household.id, id), retryHousehold),
                        )
                      }
                    >
                      Remove
                    </button>
                  </>
                )}
                {!isOwner && id === uid && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      run(() => (deps.removeMember ?? removeMember)(household.id, uid), () => {
                        retryHousehold();
                        navigate("/");
                      })
                    }
                  >
                    Leave household
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      {isPrimary && (
        <>
          <section className="panel" aria-labelledby="hh-backup">
            <h2 id="hh-backup">Backup contacts</h2>
            <p className="muted">A backup contact gets a critical alert if nobody here answers it in time.</p>
            <button type="button" disabled={busy} onClick={onInvite}>
              Invite a backup contact
            </button>
            {link && (
              <div className="invite">
                <p className="invite-link">{link.url}</p>
                <button type="button" onClick={onCopy}>
                  {copied ? "Copied" : "Copy"}
                </button>
                {link.qr && <img src={link.qr} alt="Invite QR code" width={200} height={200} />}
              </div>
            )}
            {openInvites.length === 0 && <p className="muted">No open invites.</p>}
            {openInvites.length > 0 && (
              <ul className="invites">
                {openInvites.filter((i) => i.id !== hidden).map((i) => {
                  const hours = Math.max(1, Math.ceil((i.expiresAt!.toMillis() - now()) / 3_600_000));
                  return (
                    <li key={i.id}>
                      <span>{`Expires in ${hours} h`}</span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          undoable.schedule(i.id, "Revoked the invite.", () =>
                            run(
                              () => (deps.revokeInvite ?? revokeInvite)(household.id, i.id),
                              // A revoked invite's link and QR no longer work: take them off the screen.
                              () => setLink((l) => (l?.inviteId === i.id ? null : l)),
                            ),
                          )
                        }
                      >
                        Revoke
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
          <section className="panel" aria-labelledby="hh-escalation">
            <h2 id="hh-escalation">Escalation</h2>
            <label>
              Escalate after (seconds)
              <input
                type="number"
                name="escalateAfterSec"
                inputMode="numeric"
                autoComplete="off"
                min={MIN_SEC}
                max={MAX_SEC}
                value={delay ?? String(household.settings.escalateAfterSec)}
                onChange={(e) => setDelay(e.target.value)}
                onBlur={onDelayBlur}
              />
            </label>
            {delayError && (
              <p role="alert" className="field-error">
                Enter 15 to 600 seconds.
              </p>
            )}
          </section>
        </>
      )}
    </section>
  );
}
