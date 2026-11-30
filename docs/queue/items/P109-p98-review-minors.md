# P109 — P98 review minors

Status lives in the index (`../README.md`), not here.

## Why

P98's final whole-branch review left five minor findings in the offline TTS tools. None breaks a run today, but the help text misleads anyone running against a billed project. Not judge-facing.

## Sources

- `docs/superpowers/specs/2026-11-30-p98-tools-tts-3-8-design.md`
- `docs/queue/items/P98-clipgen-and-voiceeval-tts-on-gemini-3-8.md` (Log, "Final review")
- `tools/clipgen/generate.py`, `tools/mediagen/generate.py`, `tools/voiceeval/src/voicesPage.ts`, `tools/voiceeval/src/cloud.ts`, `tools/voiceeval/README.md`

## Decided

Owner approved adding it (2026-11-30). Low priority. No billed calls and no hosted deploy. Fix the five:

1. The `--i-know-its-billed` help in `tools/clipgen/generate.py` and `tools/mediagen/generate.py` still says "allow quota calls after the deadline"; it now also unlocks any project but the quota one.
2. The voiceeval voices report says `${PHRASES.length} phrases per voice` even when `phrases=N` limits the run (`voicesPage.ts`).
3. A clipgen TTS prompt ending in `": "` sends empty spoken text (`split_style`): refuse it with a clear error.
4. voiceeval case styles end in ":" ("Say calmly, in Spanish:") and keep it in `speechMetadata.style`: strip it, as clipgen does.
5. Note in `tools/voiceeval/README.md` that `generate()` makes only missing clips, so a rerun keeps clips made on the retired 3.1 model.

## Open question

None.

## Done when

- Items 1-4 each have a test that failed first and now passes; item 5 is in the README.
- `bash tools/clipgen/generate.test.sh` and `npm --prefix web run test:voiceeval` pass.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-30: added from P98's close-out, owner approved.
- 2026-11-30: done. Spec `docs/superpowers/specs/2026-11-30-p109-p98-review-minors-design.md`, plan `docs/superpowers/plans/2026-11-30-p109-p98-review-minors.md`. (1) `--i-know-its-billed` help in clipgen and mediagen (and clipgen's docstring) now says "allow billed calls: after the quota deadline, or on any project but the quota one"; mediagen already refused non-quota projects through `cg.Vertex.send` → `check_all`, so no code change there (the spec's premise was wrong), only three regression tests. (2) `phrasesPerVoice(jobs)` in `voices.ts` feeds the voices report line. (3) clipgen exits 2 on a TTS prompt with nothing after the style ("Shout: "), dry run included, before any request. (4) voiceeval `ttsParts` drops a style's trailing ":". (5) README rerun note. Each test failed first. Also fixed `test_deadline_refuses` (already red: its date predated the Sprint 3 deadline). Tests: `bash tools/clipgen/generate.test.sh` 40 ok / 0 FAIL; `python3 -m unittest tools/mediagen/test_generate.py` 18 OK; `npm --prefix web run test:voiceeval` 45/45, typecheck clean. Final whole-branch review (fresh Opus reviewer): no Critical/Important. Deferred minors: the empty-text check stops a run on any named bad TTS clip even when its output exists (fails safe); a style of only ":" is sent as "". Pre-existing, not fixed: mediagen's disk floor checks clipgen's `.out`, not `MEDIAGEN_OUT`.
