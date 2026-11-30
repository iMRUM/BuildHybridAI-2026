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
