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
- 2026-11-18: **done.** Spec `docs/superpowers/specs/2026-11-18-p23-tile-decided-rule-design.md`, plan `docs/superpowers/plans/2026-11-18-p23-tile-decided-rule.md`. Session `aebcdc5d-e045-419c-9fbf-9745521f9dea` (`claude --resume aebcdc5d-e045-419c-9fbf-9745521f9dea`).
  - **Changed:** the router runs `VisualDecider.decide` before it records a frame or vision check, and the record carries `decidedRuleIds` (event written, or held by the cooldown) and `heldRuleIds` (cooldown only). `tileVerdict` names the decided rule. A match that decided nothing (fall still being timed) shows "Watching…". A match whose rules were all cooldown-held keeps the tile's earlier verdict (e.g. the cloud's "no"). Old decisions without the field keep the `ruleIds[0]` fallback.
  - **Wider than the premise:** a fall or custom-rule match on a camera that also watches fire used to show "Unattended fire" too (the prompt's `ruleIds` always start with the fire rules). Fixed by the same change.
  - **Tests:** `npm --prefix web test` → 57 files, 478 tests passed. `npm --prefix web run build` → ok. New: 6 router tests ("createRouter: decided rule on the decision"), 5 verdict tests ("tileVerdict: the rule the router decided (P23)"), including the start-floor case.
  - **Live check** (owner's Chrome, Firestore/Auth/Storage emulators, Nano ready, `fire-unattended.mp4` as a URL source in Kitchen, hub reloaded so the start floor applied): at ~26 s, tile "⚠ Fire or smoke (people present)" · cloud ✓, newest event "Fire or smoke (people present)" · on-device → cloud confirmed. At ~1 min (18 checks, later ones cooldown-held) the tile still showed the same. After 2 min (41 checks) tile "⚠ Unattended fire" · on-device, newest event "Unattended fire" · checking in the cloud.
  - **Execution report:** native execution (executing-plans), ledger kept; Tasks 1–3 complete; final whole-branch review by a fresh opus reviewer: no Critical/Important as labelled; one Minor regraded to Important and fixed (cooldown-held match overrode a cloud dismissal on the tile), test RED→GREEN. Rulings: test helper skips cooldown/no-rule records; the absent-field fallback is covered by an existing test; the "Watching…" badge follows the decision kind (spec updated); `decide()` throwing would lose a log line (it doesn't throw). Deferred minor: the router debug page could show `decidedRuleIds`.
