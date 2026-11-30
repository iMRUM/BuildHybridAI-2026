# P103 — Verdict line leads with an open warning alert, like the badge

Status lives in the index (`../README.md`), not here.

## Why

P99's final review (2026-11-30) found the two status lines on a hub camera card can still disagree. P91's badge (`cardBadges`) leads with any open alert, warning or critical (`isOpenAlert`), and with a pending event ("Checking…"). The verdict line (`tileVerdict`) only leads with an open *critical* alarm (P43). Example: a card with an open warning alert and a newer no-match, or a newer cooling info match, shows the warning on the badge and something else on the line. P91's spec says the two never disagree. The owner asked to queue it.

## Sources

- `web/src/ui/hub/verdict.ts` (`tileVerdict`, `coolingEvent`, `fromEvent`, `isOpenAlert`)
- `web/src/ui/hub/badges.ts` (the `live` / `open` block in `cardBadges`) and `badges.test.ts`
- P99's Log (rulings and deferred minors) and its knowledge-log entry; P43 for why critical alarms lead the line

## Decided

- The verdict line and the badge must agree (P91 spec anti-goal).
- P99's cooling hold (`coolingEvent`) stays as is.

## Open question

Should the line lead with open warning alerts too, and with a pending event, in the same order as the badge (pending or open first, then cooling, then the router's decision)? Or should both share one "what leads this card" function? Is there any case where the line should show a newer check over an open warning?

## Done when

- The badge and the line agree for an open warning alert with a newer no-match, for a pending event (including one with no server time yet), and for an old stuck pending event with a newer cooling match.
- Tests cover each of those cases.
- The `web/` tests pass.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-30: added via /superbrainstorming extend, from P99's closeout (owner asked to queue it).
- 2026-11-30: done. One shared `leadEvent()` in `web/src/ui/hub/verdict.ts` now decides what leads a camera card, for both the verdict line (`tileVerdict`) and the P91 badge (`cardBadges`). Order: the newest open critical alarm (the same event `alarmFor` gives the answer buttons; "Checking" while pending), else the newest pending check, open alert (warning too) or cooling match (P99), else the router's decision. `fromEvent` reads any pending event as "Checking in the cloud…". The owner chose "critical first" over strictly-newest. Badge change: a newer non-critical pending check no longer hides an open fire. Tests: new `agree()` cases in `badges.test.ts` (open warning + newer no-match; pending, with and without server time; pending fire alone; old stuck pending + newer cooling match; newer pending over open fire) and `verdict.test.ts` "what leads the card (P103)"; the old "an open warning does not override" test was flipped. `cd web && npm test`: 184 files, 2628 passed, 1 expected fail; `npx tsc --noEmit` clean. Final review (fresh reviewer): no Critical/Important; its Minor 1 (answer buttons could answer a different alarm than the card names) re-graded Important and fixed (`leadEvent` step 1 = `alarmFor`). Deferred minors: `coolingEvent` now only used by tests; cloud-vision pending tests cover a state the router does not write today; with nothing leading, a disconnected hub can show line "Checking" vs badge "Connecting" (pre-existing). Spec: `docs/superpowers/specs/2026-11-30-p103-shared-card-lead-design.md`; plan: `docs/superpowers/plans/2026-11-30-p103-shared-card-lead.md`.
