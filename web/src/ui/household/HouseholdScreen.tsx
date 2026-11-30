import { Menu, MenuItem } from "../shell/Menu";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import QRCode from "qrcode";
import { useAuth } from "../../auth/AuthProvider";
import { db } from "../../firebase/app";
import { setEmailAlerts, updateSettings } from "../../household/household";
import { HouseholdError } from "../../household/HouseholdError";
import { sendTestEmail, testEmailOutcome, testEmailRetryAfter, type TestEmailOutcome } from "../../household/testEmail";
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
  setEmailAlerts?: (hid: string, uid: string, on: boolean) => Promise<void>;
  sendTestEmail?: (hid: string) => Promise<void>;
  toDataURL?: (text: string) => Promise<string>;
  navigate?: (to: string) => void;
  origin?: string;
  now?: () => number;
  /** How long Remove and Revoke wait with an Undo (P43). */
  undoMs?: number;
};

const ROLE_TEXT = { primary: "Primary", secondary: "Backup" } as const;
const DELAYS = [30, 60, 120, 300] as const;
const delayChoices = (stored: number) => (DELAYS.includes(stored as (typeof DELAYS)[number]) ? [...DELAYS] : [...DELAYS, stored].sort((a, b) => a - b));
const delayLabel = (sec: number) => (sec % 60 === 0 ? `${sec / 60} min` : `${sec} s`);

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
  const [copyFailed, setCopyFailed] = useState(false);
  /** P111: the switch's value while its save is in flight; null shows the stored value. */
  const [emailPending, setEmailPending] = useState<boolean | null>(null);
  /** P111: the switch's own save result, shown under it. */
  const [emailSave, setEmailSave] = useState<"saved" | "failed" | null>(null);
  /** P118: the test email's own state, separate from the switch's save. */
  const [testEmail, setTestEmail] = useState<"sending" | TestEmailOutcome | null>(null);
  /** P118: seconds until the server takes another test email (1 per minute); the button counts it down. */
  const [testWaitUntil, setTestWaitUntil] = useState(0);
  const [, setTestTick] = useState(0);
  const testWait = Math.max(0, Math.ceil((testWaitUntil - Date.now()) / 1000));
  useEffect(() => {
    if (testWaitUntil <= Date.now()) return;
    const t = setInterval(() => {
      setTestTick((n) => n + 1);
      if (Date.now() >= testWaitUntil) clearInterval(t);
    }, 1000);
    return () => clearInterval(t);
  }, [testWaitUntil]);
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
        <h1>People</h1>
        <Empty
          title="Sign in with Google to add a backup contact."
          hint="A backup contact gets a critical alert when nobody here answers it in time. Guests can watch and get alerts, but can't invite anyone."
        />
      </section>
    );
  if (state.status === "error") return <HouseholdError state={state} />;
  if (state.status === "loading") return <Loading label="Loading people…" />;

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
      setCopyFailed(false);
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
      if (!navigator.clipboard) throw new Error("no clipboard");
      await navigator.clipboard.writeText(link.url);
      setCopied(true);
    } catch {
      // The link isn't printed (P78), so a failed copy shows it to select by hand (final review I1).
      setCopyFailed(true);
    }
  };

  // P78 (decision 11a): four plain choices; a stored value outside them shows as a fifth, unchanged.
  const onDelay = async (sec: number) => {
    if (sec === household.settings.escalateAfterSec) return;
    await run(() => (deps.updateSettings ?? ((h, p) => updateSettings(db, h, p)))(household.id, { escalateAfterSec: sec }));
  };

  // P111: each member's own email opt-in. It has its own save state (not the screen's busy flag), shows the
  // new value while saving, says Saved or Couldn't save under the switch, and falls back on a failed save.
  const emailStored = profiles.find((p) => p.uid === uid)?.emailAlerts === true;
  const emailOn = emailPending ?? emailStored;
  const address = user.email ?? null;
  const onEmail = async (on: boolean) => {
    setEmailPending(on);
    setEmailSave(null);
    // A test result describes the old setting; the limits that block the button stay.
    setTestEmail((t) => (t === "daily-limit" || t === "email-off" ? t : null));
    try {
      await (deps.setEmailAlerts ?? ((h, u, v) => setEmailAlerts(db, h, u, v)))(household.id, uid, on);
      setEmailSave("saved");
    } catch {
      setEmailSave("failed");
    } finally {
      setEmailPending(null);
    }
  };
  const onTestEmail = async () => {
    setTestEmail("sending");
    try {
      await (deps.sendTestEmail ?? sendTestEmail)(household.id);
      setTestEmail("sent");
      setTestWaitUntil(Date.now() + 60_000);
    } catch (e) {
      const outcome = testEmailOutcome(e);
      setTestEmail(outcome);
      if (outcome === "too-soon") setTestWaitUntil(Date.now() + testEmailRetryAfter(e) * 1000);
    }
  };
  // Limits and setup are said quietly (red means danger); only a send that failed is an alert.
  const testEmailNote: Partial<Record<TestEmailOutcome, string>> = {
    "too-soon": "You can send one test email a minute.",
    "daily-limit": "You've sent 5 test emails today. Try again tomorrow.",
    "no-verified-email":
      "Your Google account's email isn't verified, so Hearthguard can't email it. Verify it in your Google account, then try again.",
    "email-off": "Email isn't set up on this hub yet, so alerts reach only your phone.",
  };
  const testEmailError: Partial<Record<TestEmailOutcome, string>> = {
    offline: "Couldn't send. Check your connection and try again.",
    failed: "Couldn't send the test email. Try again in a minute.",
  };
  const testOutcome = testEmail && testEmail !== "sending" ? testEmail : null;
  const emailWhen =
    household.myRole === "primary"
      ? "when the hub confirms an alert"
      : "when nobody answers a critical alert in time";
  const emailHint = !address
    ? "Your Google account has no email address, so alerts reach only your phone."
    : testEmail === "email-off"
      ? testEmailNote["email-off"]
      : emailOn
      ? `On. An email also goes to ${address} ${emailWhen}.`
      : `Off. Alerts reach only your phone. Turn this on to also get an email at ${address} ${emailWhen}.`;

  const openInvites = invites.filter(
    (i) => !i.usedBy && !i.revoked && i.expiresAt !== null && i.expiresAt.toMillis() > now(),
  );
  const nameOf = (id: string) => profiles.find((p) => p.uid === id)?.displayName || "Unnamed member";
  const memberIds = Object.keys(household.members);

  return (
    <section className="household">
      <h1>People</h1>
      {error && <ErrorState message={error} />}
      {undoable.pending && (
        <p className="banner info undo-toast" role="status">
          {undoable.pending.label}{" "}
          <button type="button" className="compact" onClick={undoable.undo}>
            Undo
          </button>
        </p>
      )}
      <section className="panel" aria-labelledby="hh-alerts">
        <h2 id="hh-alerts">Your alerts</h2>
        <label className="email-alerts">
          <input
            type="checkbox"
            role="switch"
            className="switch"
            aria-describedby="hh-alerts-hint"
            checked={emailOn}
            disabled={emailPending !== null || !address}
            onChange={(e) => void onEmail(e.target.checked)}
          />
          Email me alerts
        </label>
        <p id="hh-alerts-hint" className="muted">{emailHint}</p>
        {emailSave === "saved" && (
          <p className="email-save" role="status">Saved.</p>
        )}
        {emailSave === "failed" && (
          <p className="field-error" role="alert">Couldn't save. Check your connection and try again.</p>
        )}
        {address && (
          <div className="test-email">
            {testEmail !== "email-off" && (
              <button
                type="button"
                disabled={testEmail === "sending" || testEmail === "daily-limit" || testWait > 0}
                onClick={() => void onTestEmail()}
              >
                {testEmail === "sending" ? "Sending…" : testWait > 0 ? `Send again in ${testWait} s` : "Send a test email"}
              </button>
            )}
            {testOutcome === "sent" && (
              <p className="email-save" role="status">
                Sent to {address}. Look for "Hearthguard test email" in your inbox or spam folder.
              </p>
            )}
            {testOutcome && testOutcome !== "email-off" && testEmailNote[testOutcome] && (
              <p className="muted" role="status">{testEmailNote[testOutcome]}</p>
            )}
            {testOutcome && testEmailError[testOutcome] && (
              <p className="field-error" role="alert">{testEmailError[testOutcome]}</p>
            )}
          </div>
        )}
      </section>

      <section className="panel" aria-labelledby="hh-members">
        <h2 id="hh-members">Members</h2>
        <ul className="members">
          {memberIds.filter((id) => id !== hidden).map((id) => {
            const role = household.members[id];
            return (
              <li key={id}>
                <span className="member-name">{nameOf(id)}</span> <span className="pill">{ROLE_TEXT[role]}</span>
                {isOwner && id !== uid && (
                  <Menu label={`Options for ${nameOf(id)}`} buttonLabel="⋯" className="member-menu">
                    <MenuItem
                      disabled={busy}
                      onSelect={() =>
                        void run(
                          () => (deps.setMemberRole ?? setMemberRole)(household.id, id, role === "primary" ? "secondary" : "primary"),
                          retryHousehold,
                        )
                      }
                    >
                      {role === "primary" ? "Make secondary" : "Make primary"}
                    </MenuItem>
                    <MenuItem
                      danger
                      disabled={busy}
                      onSelect={() =>
                        undoable.schedule(id, `Removed ${nameOf(id)}.`, () =>
                          run(() => (deps.removeMember ?? removeMember)(household.id, id), retryHousehold),
                        )
                      }
                    >
                      Remove
                    </MenuItem>
                  </Menu>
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
                {link.qr && <img src={link.qr} alt="Invite QR code" width={200} height={200} />}
                <div className="invite-side">
                  <p className="muted small">The backup contact scans this, or opens the link you send them.</p>
                  <button type="button" onClick={onCopy} data-link={link.url}>
                    {copied ? "Copied" : "Copy link"}
                  </button>
                  {copyFailed && (
                    <label className="invite-fallback small">
                      Couldn't copy. Select the link:
                      <input aria-label="Invite link" name="inviteLink" autoComplete="off" readOnly value={link.url} onFocus={(e) => e.currentTarget.select()} />
                    </label>
                  )}
                </div>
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
            <fieldset className="field escalation-choice">
              <legend id="hh-escalate-after">Call the backup after</legend>
              <div className="segmented" role="radiogroup" aria-labelledby="hh-escalate-after">
                {delayChoices(household.settings.escalateAfterSec).map((sec) => (
                  <label key={sec}>
                    <input
                      type="radio"
                      name="escalateAfterSec"
                      checked={household.settings.escalateAfterSec === sec}
                      disabled={busy}
                      onChange={() => void onDelay(sec)}
                    />
                    {delayLabel(sec)}
                  </label>
                ))}
              </div>
              <p className="field-hint">If nobody here answers a critical alert in time, your backup contacts get it.</p>
            </fieldset>
          </section>
        </>
      )}
    </section>
  );
}
