# P55 — Audio clip window 2 s before + 3 s after the trigger

Status lives in the index (`../README.md`), not here.

## Why

The P46 sweep found that the hub's audio clip (4 s before the trigger + 1 s after) holds only about 1 s of the event, so the cloud often misses it. Moving the window to 2 s before + 3 s after costs the same and, on the harness clips (app column, pooled repeats):
- raises recall for smoke alarm (75 → 97%) and baby crying (63 → 94%);
- cuts glass-breaking false alarms from 18 in 6 repeats to 1 in 8 (recall 60 → 45%);
- leaves call for help about the same (79/63 → 81/66).

## Sources

- `docs/evidence/accuracy.md` ("Audio after the window change")
- `docs/queue/items/P46-cost-quality-sweep-round-2.md` (Log: price batch, final runs, owner's decisions)
- `web/src/triggers/defaults.ts` (`clipBeforeMs`, `clipAfterMs`, `pcmRingSec`), `web/src/triggers/engine.ts` (clip window)
- `web/src/inference/router/audio.ts` (`CLIP_MS`, `durationMs`, `ALARM_HOLD_MS`)
- `tools/harness/README.md` ("Sweep mode": `audioBeforeMs` / `audioAfterMs`)

## Decided

- Owner, 2026-11-21 (P46): 2 s before + 3 s after the trigger.
- Waits for P47, which owns `web/src/triggers`.
- An audio alert reaches the cloud about 2 s later than today; that is accepted.
- Model and prompt stay `gemini-3.5-flash-lite` v5.

## Open question

How do the longer after-window and the alarm-pattern hold (`ALARM_HOLD_MS`, 6 s) interact? Does a 3 s wait after the trigger change when a smoke-alarm match is accepted or dropped? And does `pcmRingSec` still cover a late pattern follow-up?

## Done when

- `clipBeforeMs` 2000 and `clipAfterMs` 3000 in the app, with tests, and the router's clip duration matches.
- A harness run with `audioBeforeMs` 2000 / `audioAfterMs` 3000 is logged here. Use the quota project while it lasts (until Mon 2026-11-23 23:59 PT), otherwise the main project within budget.
- `docs/evidence/accuracy.md` shows the new window as shipped.
- Hosting is deployed to `hearthguard-2026` and the hosted app is checked.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-21: added by `/superbrainstorming` extend mode from P46's findings.
- 2026-11-22: **closed** (`/pick done P55`). `clipBeforeMs` 2000 / `clipAfterMs` 3000 in `web/src/triggers/defaults.ts`; the router's `CLIP_MS` is now `clipBeforeMs + clipAfterMs` (5000). Harness `LIVE_CONFIG` reads the same defaults. Open question answered: acceptance with `ALARM_HOLD_MS` is unchanged (a match still needs the T3/T4 pattern within 6 s of the trigger); the verdict lands ~trigger + 5 s, so the hold waits ~1 s; a verdict after + 6 s is decided at once. `pcmRingSec` 12 still covers a 6 s-late follow-up (8 s back). Tests: `npm --prefix web test` 121 files / 1358 passed, 1 expected fail (on the tree merged with master); `npm --prefix web run test:harness` 13 files / 108 passed, 1 skipped; `tsc --noEmit` clean. Harness run on the quota project (audio rules, 2000/3000, 3 repeats, 84 calls, $0.0683 at list price, free): app P/R smoke 100/83, baby 100/100, glass 83/67, help 78/58; $0.00081 per call; p50 1.8 s; raw record `docs/evidence/runs/sweep-p55-audio-2026-11-22.json`. `docs/evidence/accuracy.md` shows 2 s + 3 s as shipped. Final whole-branch review (fresh reviewer): no critical; one important (stale triggers README line) fixed; three minors deferred (see knowledge log). Owner approved merge and a hosting-only deploy to `hearthguard-2026`; hosted check in the knowledge log. Spec `docs/superpowers/specs/2026-11-22-p55-audio-clip-window-design.md`, plan `docs/superpowers/plans/2026-11-22-p55-audio-clip-window.md`. Session `e5adc5da-f037-464d-addd-3c42ed8f4d7d` (resume with `claude --resume e5adc5da-f037-464d-addd-3c42ed8f4d7d`).
