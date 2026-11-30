# P106 — Cooldown countdown under each fired rule (Impeccable)

Status lives in the index (`../README.md`), not here.

## Why

After a rule fires it creates no new event until its cooldown ends (120 s for the Kitchen cat). Nothing on screen says so: the badge and verdict line hold the match (P99), but not that the rule is cooling or when it can fire again. A countdown under every rule that has fired explains why a second cat makes no new alert, and shows judges the rule engine is deliberate. The owner asked for it (2026-11-30), through Impeccable.

## Sources

- `web/src/ui/hub/verdict.ts` (`coolingEvent`, the single cooling hold since P99) and `web/src/ui/hub/badges.ts`
- The camera card's rule chips (P91) and `web/src/ui/hub/rules/RuleRow.tsx` (the Rules drawer rows)
- `web/src/rules/cooldown.ts` (`CooldownGate`, per rule per source)
- P105 (cooldown chooser): show durations in words the same way it does
- Knowledge log, "P91" and "P99"

## Decided

- The countdown comes from the same cooling hold the badge and verdict line use (`coolingEvent`), so the three always agree.
- The UI work goes through Impeccable (owner's standing rule for UI items), shape then polish.

## Open question

Where does "under every rule" go: the camera card's rule chips, the Rules drawer rows, or both? Per-second ticking or something calmer? What does a screen reader announce (no per-second live-region chatter)? Cooldowns are per source: how does a rule on several cameras show it?

## Done when

- After a rule fires, a countdown shows under it on the chosen surface(s) until its cooldown ends, then disappears; it agrees with the badge and the verdict line.
- Tests cover a cooling rule, one whose cooldown ended, and one that never fired; the `web/` tests pass.
- An Impeccable critique and polish pass is done.
- It has been checked on the hosted demo with the Kitchen cat card.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-30: added via /add (owner asked; use Impeccable).
- 2026-11-30: done on branch `P106-cooldown-countdown-under-each-fired-rule`. Session `7c870126-afbe-4ee8-9291-bdc3611f7404` (resume with `claude --resume 7c870126-afbe-4ee8-9291-bdc3611f7404`). Spec `docs/superpowers/specs/2026-11-30-p106-cooldown-countdown-design.md`, plan `docs/superpowers/plans/2026-11-30-p106-cooldown-countdown.md`, critique `docs/design/p106-cooldown-countdown-critique.md` (screens in `docs/design/p106/before/` and `after/`).
  - **What changed:**
    - After a rule fires, its rule chip on the hub camera card reads "can re-alert in 1:40" in place of the "rule" caption until the rule's cooldown ends.
    - `cooldownLeft` (`web/src/ui/hub/verdict.ts`) works out the time left from the newest event for that rule and camera (`createdAt + cooldownSec`). It counts answered and dismissed events too, because the router's gate does.
    - The value is rounded up to the hub's 5 s tick and capped at the cooldown, so it never counts up. A 0 s cooldown shows nothing.
    - New chip state `cooling` (dotted border) for a rule that still cools after its alert was answered. Cooling chips sort right after matched and checking chips and are never folded behind "+N more".
    - A card whose badge says "Not watching" shows no countdown.
    - Screen readers hear "Rule: X, can re-alert in 1 minute 40 seconds" from the label only, with no live region.
    - `clockDuration` added to `web/src/rules/duration.ts`. The Rules drawer and the router are unchanged.
  - **Owner decisions:**
    - The countdown is on the card chips only, and shows both while the alert is open and after an answer.
    - It keeps counting after an answer.
    - It ticks every 5 s and is worked out from events.
    - Wording: "can re-alert in m:ss".
  - **Tests:** `cd web && npm test` → 185 files, 2702 passed, 1 expected fail. `npx tsc --noEmit` is clean. New tests cover a cooling rule, an ended one, one that never fired, an answered or dismissed one, another rule alerting, a not-watching card, the "+N more" fold, the 5 s rounding, the cap, and a zero cooldown.
  - **Impeccable:** dual-agent critique scored 17/28. All five fixes were polished in, and checked live at 1440 and 390 px against the local demo (Vite and emulators).
  - **Final review:** a fresh reviewer (Opus) found 1 Important (a zero-cooldown rule showed "0:00" for one tick). Fixed test-first.
  - **Deferred minors:**
    - Chips with a countdown drop the state word from their screen-reader label, so a matched chip and a cooling chip sound the same.
    - `TICK_SEC` in `verdict.ts` duplicates `useNow(5000)`.
    - The spec's wording lines predate the owner's change to "can re-alert".
  - **Hosted check:** the Kitchen cat card on the hosted demo is checked after the branch lands on master and hosting is deployed from master (owner rule).
- 2026-11-30: landed on master (merge `44558bc`; full suite on the merged result: 185 files, 2702 passed, 1 expected fail; `tsc` clean). Hosting was deployed from master, and the live bundle `assets/index-DVhUr3tw.js` matches `web/dist`. Hosted check: Try the demo, 4 cameras, cloud checks on. The Kitchen cat fired within 11 s; its chip read "can re-alert in 2:00" and stepped 1:55 → 1:50 → 1:45 → 1:40 while the badge held "Cat on counter". The fire and warning cards showed theirs too. Cloud checks were turned off afterwards.
