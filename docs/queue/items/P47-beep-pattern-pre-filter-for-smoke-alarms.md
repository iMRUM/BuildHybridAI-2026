# P47 — Beep-pattern pre-filter for smoke alarms

Status lives in the index (`../README.md`), not here.

## Why

In P32, microwave beeps and a kettle whistle matched smoke-alarm on every repeat, in every model and prompt tried, so prompt wording alone does not fix it. A smoke alarm has a standard temporal pattern (T3: three beeps, then a pause) at about 3 kHz. A plain signal-processing trigger can drop non-alarm beeps before any cloud call, which cuts false alarms and cost.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.1 (sources and triggers, no AI), §6
- `docs/queue/items/P32-cloud-tuning-on-the-quota-project.md` Log (persistent misses)
- `web/src/triggers/`
- `tools/harness/clips/manifest.json` (smoke-alarm clips and hard negatives)

## Decided

- Owner, 2026-11-21: approved.
- No ML: the filter is plain signal processing (README "Standing constraints").
- A real smoke alarm must never be filtered out: recall on smoke-alarm stays at 100%.

## Open question

Which features separate a T3 alarm from microwave, oven-timer and kettle sounds (pitch band, beep length, the 3-beep cadence), and how strict can the filter be before real alarms filmed from far away are lost?

## Done when

- On the harness clips (including any P45 adds), every smoke-alarm positive passes the filter, and microwave-beeps and kettle-whistle do not reach the cloud.
- Unit tests in `web/src/triggers` cover the pattern detector; `npm --prefix web test` passes.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-21: added by `/superbrainstorming` (quota push: more eval cases, best results at the lowest price, before the quota ends Mon 2026-11-23 23:59 PT).
- 2026-11-21: Part 1 done (spec `docs/superpowers/specs/2026-11-21-p47-beep-pattern-filter-design.md`, plan `docs/superpowers/plans/2026-11-21-p47-beep-pattern-filter.md`). Owner chose: keep the hub's after-the-call filter (no live pre-filter); the eval page runs the same detector (approach A). `detectAlarmPattern` added; `alarmStress.test.ts`: all 4 smoke-alarm positives show T3, all 24 negatives none; 7 distant variants (gain, pink noise, echo) per positive keep T3 after tuning `beepBandRatio` 0.6→0.5 and T3 beep length ≤1000 ms; synthetic appliance beeps show none. Known limits kept as tests: real-1 + echo (6 s clip, one cycle), a timer copying T3 exactly. `npm --prefix web test`: 121 files, 1339 passed, 1 expected fail. Part 2 (harness filter, `tools/harness/src`) waits for P46 to merge.
- 2026-11-21: Part 2 closed with no new code; P46 had already built it. After merging master (P46), `tools/harness/src/audioWindow.ts` takes each clip's beep pattern from the app's own `TriggerEngine` (within `ALARM_HOLD_MS`, the hub's path). `metrics.ts` dismisses a cloud smoke-alarm match with no pattern, and the report shows a raw and an "app" column, with each row's pattern. Plan Tasks 3–4 (`decodeAudioPcm`, `filterSmokeAlarm`) are superseded by that. **Done when verified** on the saved P46 sweep `docs/evidence/runs/sweep-2026-11-21T20-23-17-006Z.json` (19 configs, all repeats, quota project). Every smoke-alarm positive (`smoke-alarm-t3`, `-real-1`, `-real-2`, `-t3-noisy`) had gate `t3`, so the filter dropped none. Every negative had no pattern, so each cloud match on microwave-beeps, kettle-whistle (and piano-music once) is dismissed in the app column. The smoke-alarm recall misses there (mostly `-real-2` in the 4 s + 1 s window) are the cloud model saying no, not the filter; P55's 2 s + 3 s window addresses them. *Done when* amended, as the spec says: microwave-beeps and kettle-whistle still reach the cloud (owner, 2026-11-21: no live pre-filter), but they are never confirmed as smoke-alarm. No P45 clips yet (P45 parked). Tests on the merged tree: `npm --prefix web test` 121 files, 1349 passed, 1 expected fail; `npm --prefix web run test:harness` 13 files, 107 passed, 1 skipped. Session `10b1f4b4-9516-43e1-969c-5f905f63cd5b`.
