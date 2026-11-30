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
- 2026-11-30: done. Premise corrected: camera frame checks do ask about a cooling rule (only the event write is held), so the live "Nothing to report" was a Nano miss with the cat still there. Owner chose: badge and verdict line both hold a matched rule's event through its cooldown unless answered or dismissed; a later frame "no" does not clear it ("Done when" amended to match). `coolingEvent` (`web/src/ui/hub/verdict.ts`) is now the single hold, used by `tileVerdict` (new optional `now`; HubScreen passes its 5 s ticking `now`) and `cardBadges`. Tests: `cd web && npx tsc --noEmit && npx vitest run --exclude 'test/**'` → 183 files, 2568 passed, 1 expected fail. Spec `docs/superpowers/specs/2026-11-30-p99-verdict-line-holds-cooling-match-design.md`, plan `docs/superpowers/plans/2026-11-30-p99-verdict-line-holds-cooling-match.md`. Inline execution, fresh final review: no Critical/Important. Rulings: an open *warning* alert still leads the badge but not the line (pre-existing P43/P91 split, out of scope); audio cards' line now also holds a cooling event (badge already did); a disabled rule's cooling event still holds until its cooldown ends (as the old badge did). Deferred minors: a pending event with no server time yet shows "Checking…" on the badge only for that moment; an old stuck pending event outranks a newer cooling match on the badge only; device clock vs server time skews the hold. Hosted-demo check pending: needs the merge and a hosting deploy from master.
- 2026-11-30: hosted check done. Hosting deployed from master `c784d81` (owner OK); live bundle `index-oU4O4E8E.js` matched the local build. In the owner's Chrome (Gemini Nano ready), the Kitchen cat camera was added to the demo. The cat fired at 12:01:44. A 1 s DOM log of the Kitchen card from 12:01:50 to 12:04:25 showed the badge "Cat on counter" and the line "Cat on the kitchen counter" the whole time, never "Nothing to report". The cat fired again after the 120 s cooldown (12:04), and the card kept the match. Not shown: whether a Nano no-match landed during the window (the decisions table was not open).
