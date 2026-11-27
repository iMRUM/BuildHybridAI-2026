# P77 — Custom audio rules reach the cloud on steady ambient sound

Status lives in the index (`../README.md`), not here.

## Why

P70's live footage showed the app's audio trigger (RMS loudness spikes, plus sustained loud sound) fires on only 13 of 69 real birdsong clips. When it does not fire the app never asks the cloud, so the app's birdsong recall is 20 % while the cloud alone gets 93 % (TP 38, FP 14, FN 3, TN 14). Any custom audio rule for a steady, quiet ambient sound (birdsong, frogs, a running stream) has the same gap.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.1 (audio trigger), §5.2 (custom rules), §5.3 (router)
- P70 item Log (2026-11-24 entry: table and the gate finding), `docs/evidence/runs/2026-11-23-p70-final-quota.json` (per-row `gate.triggered`), `tools/livecap/livecap/score.py`
- `tools/harness/liveclips/` (committed birdsong clips and manifest)
- `web/src/triggers/` (audio trigger), `web/src/inference/router/` (audio path, cooldown from P57, cloud cap from P58)
- P69 item Log (forest-sound over-fire: negatives that must not gain cloud calls)

## Decided

- Owner, 2026-11-24: queue it. Verify offline first: the trigger is local, so trigger counts need no quota. A cloud re-score waits for Sprint 3 (P44).
- Built-in audio rules keep today's trigger behaviour and cloud cost.

## Open question

What wakes a cloud check for a steady quiet sound: a slow per-source audio heartbeat while a custom audio rule is on, a spectral-change trigger, a lower threshold for custom rules only, or something else? How does it stay inside the cooldown (P57) and the cloud cap, and how often may it ask?

## Done when

- Offline (harness or a unit test over the committed liveclips birdsong clips), the trigger, or the new path, sends at least 80 % of the oracle-positive birdsong clips to the cloud.
- Built-in audio rules and P69's forest negatives send no more cloud calls than before (measured, not assumed).
- `npm --prefix web test` and `npm --prefix web run test:harness` pass.
- When Sprint 3 quota exists, the P70 birdsong rows are re-scored on the app column and logged here; until then the item can close with the offline numbers and a note.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-24: added from P70's finding (owner approved).
- 2026-11-24: done (session `edc88d1d-7367-4720-9136-dc80fb68d1f6`, `/pick --turbo`). Spec `docs/superpowers/specs/2026-11-24-p77-audio-heartbeat-design.md`, plan `docs/superpowers/plans/2026-11-24-p77-audio-heartbeat.md` (executed inline, final whole-branch review by a fresh reviewer).
  - **What changed:** the trigger engine emits an audio event `reason: "heartbeat"` when no audio event fired for `audioHeartbeatSec` (600) and the mic is not silent (loudest 5 s ≥ −70 dBFS); its clip is the loudest 5 s of the 12 s ring. `AudioCoordinator` asks only the mic's custom audio rules (cooldown applies), skips it once today's calls reach half of `dailyCalls` (`reason: "heartbeat budget"`; a pause or the cap is reported first), and marks its decisions `trigger: "heartbeat"`. A heartbeat never starts the escalation video clip, and its "no" never replaces a built-in audio warning on the hub tile. Harness app column and `livecap.score` count custom audio rules on untriggered clips as heartbeat-asked.
  - **Done when, checked:** offline rescore of `docs/evidence/runs/2026-11-23-p70-final-quota.json` with the owner's review: birdsong app column 8/3/33/25 (73 % precision / 20 % recall) → 38/14/3/14 (73 % / 93 %), equal to the cloud alone; every other rule unchanged. Every oracle-positive birdsong clip now reaches the cloud (≥ 80 %). Built-in audio rules: no heartbeat calls (unit tests). P69/P53 forest set: partly met. Custom-rule mics do make new calls by design (≤ 144/day/mic, stopped at half the daily cap); on P53's 120 saved custom-audio rows (chainsaw-forest, frogs-calling) heartbeat scoring adds 1 TP and 3 FP over the 12 clips that raised no trigger. The app column assumes the sound is present when the heartbeat comes: exact for steady sound, an upper bound for intermittent sound (README, `score.py` output).
  - **Tests:** `npm --prefix web test` 1879 passed + 1 expected fail; `npm --prefix web run test:harness` 153 passed + 1 skipped; `python3 -m unittest discover -s tools/livecap -p 'test_*.py'` 72 OK.
  - **Rulings:** custom = `rule.kind === "custom"`; heartbeat timer restarts on any engine audio event (not only one that made a cloud call); a heartbeat match on an escalating custom rule gets a snapshot but no video clip; the harness now scores every custom audio rule this way, so P53/P69 app-column numbers before P77 are not comparable with new runs; the Task 1 test uses a quiet onset (a loud one rightly fires the level trigger).
  - **Deferred minors (final review, not queued):** the hub table and stats do not show heartbeat checks as such (the `trigger` field is there for it); the active-window search runs twice per heartbeat; `durationMs` says 5000 for a shorter early clip; an escalate match may claim a recording an earlier motion candidate started (pre-existing); the "own sound playing" mute logs a skipped row for heartbeats on mics with no custom rules.
  - **Cloud re-score** on the app path waits for Sprint 3 (P44).
- 2026-11-27: app-path re-score on `hearthguard-2026` (billed, owner OK; Sprint 3 quota has no Firebase): gemini-3.5-flash-lite, prompt v5, custom audio asked with the built-ins, 100 calls, 0 errors, $0.0605. `docs/evidence/runs/2026-11-27-sprint3-rescore-main.json`.

| rule | n+ | n− | cloud P | cloud R | app P | app R |
|---|---|---|---|---|---|---|
| smoke-alarm | 10 | 64 | 67% | 100% | 100% | 100% |
| glass-breaking | 13 | 61 | 75% | 46% | 75% | 46% |
| birdsong | 18 | 8 | 89% | 94% | 89% | 94% |
