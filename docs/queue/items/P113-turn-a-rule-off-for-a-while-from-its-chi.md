# P113 — Turn a rule off for a while from its chip (Impeccable)

Status lives in the index (`../README.md`), not here.

## Why

During P106's critique (2026-11-30), the owner asked for buttons on a camera card's rule chip to turn the rule "off for X time", next to its "can re-alert in m:ss" countdown. Today the only control is the Rules drawer's on/off switch, which stays off until someone remembers to turn it back on. A quiet period with an end ("off for 1 h") lets someone mute a noisy rule (a cat that keeps visiting, a fireplace evening) without the risk of forgetting to turn it back on.

## Sources

- P106 spec `docs/superpowers/specs/2026-11-30-p106-cooldown-countdown-design.md` and critique `docs/design/p106-cooldown-countdown-critique.md` (owner's request, in "Owner's answers")
- `web/src/ui/hub/RuleBadges.tsx`, `web/src/ui/hub/badges.ts` (chips, `cooling` state, P106)
- `web/src/ui/hub/rules/RuleRow.tsx` (the on/off switch today)
- `web/src/rules/model.ts` (rule validation), `web/src/rules/cooldown.ts` (`CooldownGate`), `firestore.rules`
- `web/src/inference/router` (where rules are checked and events written)

## Decided

- The owner asked for it (2026-11-30). The exact wording is ours to propose, e.g. "Off for 15 min · 1 h · until tomorrow", plus a way to turn the rule back on early.
- It is a stored "off until" time, so every device and the router honour it. The rule's own on/off switch stays as it is.
- The UI work goes through Impeccable (shape, critique, polish).

## Open question

Is it per rule (every camera) or per rule per camera? Where do the buttons live on a small chip (a menu on the chip, the card's ⋯ menu)? Which durations? How do the chip and the drawer say "off until 17:30"? Does the router skip the rule's checks entirely (saving cloud calls) or only drop its events?

## Done when

- A rule can be turned off for a chosen time from its chip. The router creates no events for it until then, and it turns back on by itself at that time, or earlier by hand.
- The chip and the Rules drawer row say it is off and until when.
- `firestore.rules` accepts the new field, with rules tests. The `web/` tests pass.
- An Impeccable critique and polish pass is done.
- It has been checked on the hosted demo.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-30: added via /superbrainstorming extend from P106's critique (owner asked for "off for X time" buttons; queued separately because it needs a stored snooze, router support and a Firestore rules deploy).
