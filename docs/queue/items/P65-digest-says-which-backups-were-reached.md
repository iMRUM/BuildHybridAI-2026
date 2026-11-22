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
- 2026-11-22: done. Spec `docs/superpowers/specs/2026-11-22-p65-digest-partial-reach-design.md`, plan `docs/superpowers/plans/2026-11-22-p65-digest-partial-reach.md`. Owner's choice on the open question: count only, no names in any model prompt.
  - **compact.ts:** new `reachCounts(e)` reads P60's `escalationRecipients`. When the map is non-empty it decides `escalationOutcome`: all sent → "escalated", none → "unreached", some → new "partial". Without a map (pre-P60, give-up, `{}`), P59 logic unchanged. Partial status words: "reached N of M backup contacts". `LogHeader.partial` is new (real events only); `escalated` counts full reach only. Model tally adds "Partly reached backup contacts: P." when > 0.
  - **pick.ts `renderDigest`:** first sentence adds "; N alert(s) reached only some of your backup contacts" after the P59 unreached clause, one trailing period.
  - **fixtures.ts:** `EventSpec.escalationRecipients?`.
  - **Tests:** `npm --prefix web test` → 130 files, 1544 passed, 1 expected fail; `npm --prefix web run build` → built; `npm --prefix web run test:texteval` → 6 files, 62 passed (offline).
  - **Execution:** native (executing-plans), 2 tasks, TDD red→green each. Final whole-branch review by a fresh reviewer (Opus): no Critical or Important; all five Review Focus cases confirmed; classification agrees with P60 `fromRecipients`.
  - **Rulings:** digest stays viewer-agnostic (count-only per spec); the map wins over a contradicting `escalationResult` (matches P60).
  - **Deferred minors:** `reachCounts` recomputed after `escalationOutcome`; header can read "Escalated: 0. Partly reached: 1." which a small model might shorten in free-form Ask; no texteval case for partial reach.
  - Not deployed (no `hosted:firebase`); reaches the live app with the next hosting deploy of master. Session `3f912960-cec0-48c9-9187-d187a1e6d325` (`claude --resume 3f912960-cec0-48c9-9187-d187a1e6d325`).
