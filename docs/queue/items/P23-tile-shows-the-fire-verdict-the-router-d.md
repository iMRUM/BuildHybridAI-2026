# P23 — Tile shows the fire verdict the router decided

Status lives in the index (`../README.md`), not here.

## Why

Seen live during P22: in the first 2 minutes after the hub starts, a Kitchen tile said "⚠ Unattended fire" while the event the router wrote for the same frames was "Fire or smoke (people present)" (the warning). The hub tile and the event timeline disagree on the screen judges look at most, and the tile overstates the alarm. The cause: one Nano question (`FIRE_DETECT`) serves both fire rules, so a device `match` decision carries both rule ids, and `tileVerdict` (`web/src/ui/hub/verdict.ts`, `fromDecision`) names the first one. The router picks unattended or attended afterwards, from room presence and the P05 start floor, and that choice never reaches the decision.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md`: §5.2 (built-in fire rules, "unattended") and §5.5 (hub UI)
- `docs/queue/knowledge-log.md`: the 2026-11-18 P22 entry, "New work"
- `web/src/ui/hub/verdict.ts` (`tileVerdict`, `fromDecision`), `web/src/inference/router/router.ts` (decision recording around the fire resolution), `web/src/inference/router/decisions.ts`

## Decided

- The tile must show the rule the router actually decided (the one it wrote an event for, or would have), so the tile and the timeline agree.
- A frame check that matched fire but wrote no event (cooldown) must not show a stronger alarm than the last event.

## Open question

Should the router record the decided rule on the decision (for example a `decidedRuleId`, or a separate decision for the resolved rule), or should the tile prefer the newest event for the source over a device `match`? The first keeps the tile honest without Firestore; the second needs no router change.

## Done when

- A unit test covers the start-floor case: a device fire match during the first window shows "Fire or smoke (people present)" on the tile, not "Unattended fire".
- Live on the emulators with `fire-unattended.mp4`: during the first 2 minutes the tile and the newest timeline event name the same rule, and after the window both say "Unattended fire".
- `npm --prefix web test` and `npm --prefix web run build` pass.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-18: added at the owner's request, from the P22 session's live check.
