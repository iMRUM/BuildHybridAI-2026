# P65 — Digest says which backups were reached

Status lives in the index (`../README.md`), not here.

## Why

P60 records each backup contact's outcome (`escalationRecipients`), and the alert detail names who got the alert. The away digest and Ask-your-home still read only the household-wide result. `compact.ts` writes "escalated to backup contacts" when only one of two was reached, which is the same false comfort P60 removed from the alert detail.

## Sources

- `web/src/inference/text/compact.ts` (`escalationOutcome`, the per-event line, the tally)
- `web/src/rules/model.ts` (`EventDoc.escalationRecipients`)
- `web/src/ui/alerts/escalation.ts` (`joinNames`, P60's wording)
- `docs/queue/items/P60-per-recipient-escalation-outcome.md` and `P59-digest-says-when-escalation-reached-nobody.md` Logs

## Decided

- Partial reach never reads as "escalated to backup contacts".
- Events without `escalationRecipients` (before P60) keep today's wording.
- Owner approved queueing this (2026-11-22, "go ahead with your recommendations").

## Open question

Does the digest name people? Naming them needs display names passed into the text path, and the names would go into the Nano or cloud prompt. The alternative is to say "reached 1 of 2 backup contacts".

## Done when

- A partial-reach event never reads as fully escalated in the digest line or the tally; tested.
- `npm --prefix web test` and `npm --prefix web run build` pass, and the P48 text eval (`npm --prefix web run test:texteval`) still passes.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-22: added by `/superbrainstorming` extend mode from P60's final review. Owner approved.
