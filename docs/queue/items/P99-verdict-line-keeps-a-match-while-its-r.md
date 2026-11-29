# P99 — Verdict line keeps a match while its rule cools

Status lives in the index (`../README.md`), not here.

## Why

P91's live check (2026-11-29) found the Kitchen card with a cat on the counter and "Cat on the kitchen counter" in Events, while the card's verdict line said "✓ Nothing to report". While a rule cools down, the router does not ask about it, so the next frame's "no match" is about the other rules only. `tileVerdict` still lets that no-match replace the match. This is the vision version of what P57 fixed for audio. P91's status badge already holds a match while its rule cools (`badges.ts`), so today the badge says "Cat on counter" and the line under it says "Nothing to report". The owner asked to queue it.

## Sources

- `web/src/ui/hub/verdict.ts` (`verdictDecision`, `leftOutCooling`, `onlyHeld`, `fromDecision`)
- `web/src/ui/hub/badges.ts` (the cooling hold in `cardBadges`) and `badges.test.ts`
- `web/src/inference/router` (which rule ids a vision or frame check asks about while one cools; `heldRuleIds`)
- P57's fix for audio (knowledge log, "P57"), and P91's Log and knowledge-log entry

## Decided

- The verdict line and the badge must agree (P91 spec anti-goal: they never disagree).
- A check that did not ask about a rule says nothing about that rule.

## Open question

Should the hold come from the router (mark a vision decision that left a cooling rule out, as P57 did for audio) or from the hub (reuse P91's event-based cooling hold in `tileVerdict`)? And once fixed, should `cardBadges` drop its own hold and use the shared one?

## Done when

- While a matched vision rule cools, the card's verdict line keeps showing that match, and it agrees with the badge. A later check that did ask about the rule can still clear it.
- Tests cover a no-match that left a cooling rule out, and one that asked about it.
- The `web/` tests pass.
- It has been checked on the hosted demo: the Kitchen cat card keeps "Cat on the kitchen counter" through its cooldown.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-29: added via /superbrainstorming extend, from P91's live check (owner asked to queue it).
