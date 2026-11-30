# P111 — Alerts by email (Impeccable)

Status lives in the index (`../README.md`), not here.

## Why

Alerts reach people only as phone push (FCM, `functions/src/notify.ts`), and escalation to the second contact goes the same way (`functions/src/escalate.ts`). A contact with no paired phone, blocked notifications, or only a laptop is never reached; P52 and P61 can only report that nobody was reached. An email for confirmed events and for escalation gives every household member a second channel. Members already join by email (spec "Auth"), so the address is already known. The owner asked for it on 2026-11-30, with the UI designed through Impeccable.

## Sources

- `functions/src/notify.ts`, `functions/src/escalate.ts`, `functions/src/onEvent.ts`, `functions/src/members.ts`
- `web/src/ui/household/HouseholdScreen.tsx` (where the opt-in lives)
- Spec `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.4 (escalation) and "Auth"
- P52, P60, P61 (reach outcomes); `docs/firebase.md`

## Decided

- Email is sent alongside push, never instead of it.
- Same gates as push: confirmed events with a push action, and escalation to secondary contacts.
- Opt-in per member, off by default (privacy).
- The opt-in control and any email-related UI on the Household screen go through Impeccable.
- No secrets in the repo (hackathon rules, standing constraints).

## Open question

1. Sending path: the Firebase "Trigger Email" extension (`mail` collection) or a direct SMTP/API provider from Functions?
2. Does the email carry the event snapshot, or only a link to the alert?
3. Guest/demo households: no email at all (judge-path cost and abuse)?
4. Do P60/P61's reach-outcome lines also report email delivery?

## Done when

- A confirmed push event emails opted-in primary members; escalation emails opted-in secondary members.
- Unit tests cover the gates: not opted in means no email; guest households get none.
- The opt-in control on the Household screen has had an Impeccable critique and polish pass.
- `cd functions && npm test` and `cd web && npm test` pass.
- Verified once on the hosted project with a real inbox.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-30: added via /add (owner confirmed the draft). Note: the Devpost deadline is 2026-11-30 14:00 PT; later commits are not judged.
- 2026-11-30: done (turbo; session e80ceb17).
  - **Spec:** `docs/superpowers/specs/2026-11-30-p111-alerts-by-email-design.md`.
  - **Plan:** `docs/superpowers/plans/2026-11-30-p111-alerts-by-email.md`.
  - **Answers to the open questions** (owner picked the sending path, the rest Claude's calls in the approved spec):
    1. Gmail SMTP from Functions (nodemailer), with the address and an app password in Secret Manager as `SMTP_USER` / `SMTP_APP_PASSWORD`.
    2. A link plus the push text; no snapshot.
    3. Guest households get no email.
    4. The P60/P61 reach lines are unchanged; results are logged and stored on the claim doc.
  - **What changed:**
    - `functions/src/email.ts`: gates, message and an exactly-once claim per kind (`pushClaims/{id}__email`, `__escalation__email`).
    - Wired beside push in `onEvent.ts` and the escalation sweep.
    - `members/{uid}.emailAlerts` added to the rules.
    - A "Your alerts" switch, first on the Household screen.
  - **Impeccable:** critique 17/36 (dual-agent); the owner chose to fix all 5 issues, and the polish fixed them:
    - the broken switch layout;
    - a hint that matches the switch state, linked with `aria-describedby`;
    - an inline Saved / Couldn't save message;
    - plain wording for what sends an email;
    - the panel moved first.
  - **Final review:** fresh reviewer, no Critical. Fixed:
    - the sweep waiting on an email;
    - the trigger not retrying a held email lease;
    - no email for acknowledged or hour-old events;
    - SMTP error codes logged (never addresses);
    - SMTP timeouts;
    - the docs say to set secrets before any functions deploy.
  - **Tests** (on the final branch, merged with master `38e15d2`):
    - `cd functions && npm test`: 116 passed.
    - `npm run test:emulator`: 124 passed.
    - `cd web && npm test`: 2712 passed, 1 expected fail.
    - `npm run test:rules`: 187 passed.
  - **Hosted:**
    - functions and rules deployed from the branch;
    - the owner's profile opted in;
    - test event `p111-email-test-1` written to household `JfT0…`;
    - log: push `success 1`, email `sent 1, recipients 1`;
    - the owner confirmed the email arrived and its link opens the alert.
    - Hosting (the switch) waits for master.
  - **Deferred minors:**
    - the hint for an unverified address;
    - a wrong error text when the profile doc is missing;
    - the switch stays disabled offline until the server answers;
    - a failed escalation email from the sweep is not retried.
