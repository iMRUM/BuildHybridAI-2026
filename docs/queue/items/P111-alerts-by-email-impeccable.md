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
