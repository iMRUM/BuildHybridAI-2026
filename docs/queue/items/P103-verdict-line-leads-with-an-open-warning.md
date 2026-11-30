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
