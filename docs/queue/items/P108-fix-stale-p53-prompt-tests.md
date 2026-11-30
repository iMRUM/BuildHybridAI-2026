# P108 — Fix stale p53 prompt tests

Status lives in the index (`../README.md`), not here.

## Why

`python3 -m unittest discover -s tools/clipgen -p 'test_*.py'` fails 2 of 97 tests: `test_p53_prompts` `test_round1_floor_and_distinct_total` and `test_round3_extends_every_rule` count 0 `classroom-collapsed` prompts. They broke when P92 renamed the demo Classroom rule ("A person has collapsed and is lying on the floor"). A clipgen suite that is always red hides real failures (P98 had to rule them out by hand). Not judge-facing.

## Sources

- `tools/clipgen/test_p53_prompts.py`, `tools/clipgen/p53_prompts.py`, `tools/harness/clips/custom-rules.json`
- `docs/queue/items/P92-classroom-demo-camera-never-fires.md` (Log: the rule rename), `docs/queue/items/P98-clipgen-and-voiceeval-tts-on-gemini-3-8.md` (Log: found there)

## Decided

Owner approved adding it (2026-11-30, from P98's close-out). Low priority. No billed calls and no hosted deploy.

## Open question

Do the tests key on an old rule id, or does `p53_prompts.py` no longer generate classroom prompts for the renamed rule? Fix whichever is stale without changing what the Pi already generated.

## Done when

- `python3 -m unittest discover -s tools/clipgen -p 'test_*.py'` passes with no failures.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-30: added from P98's close-out, owner approved.
- 2026-11-30: done.
  - Premise corrected: P92 did not rename a rule. It added `classroom-collapsed` to the shared `tools/harness/clips/custom-rules.json`, and two P53 tests required P53 prompts for every rule in that file. The test was stale, not the generator; `p53_prompts.py`, `prompts.json` and the Pi's output are unchanged.
  - `tools/clipgen/test_p53_prompts.py`: the round-1 floor and round-3 checks loop over `p53_prompts.RULES`; new `test_p53_rules_are_known` pins P53's 8 rule ids (`P53_RULES`) and checks each is still in `custom-rules.json`. A rule dropped from the generator, or renamed/removed in the JSON, fails; a rule another item adds does not.
  - Tests: `python3 -m unittest discover -s tools/clipgen -p 'test_*.py'`: Ran 98 tests, OK.
  - Final review (fresh Opus reviewer): 0 Critical/Important. Its Minor "the generator could drop a P53 rule unnoticed" was re-graded Important (the spec forbids weakening the checks) and fixed with the pinned ids, RED→GREEN. The plan file is now committed.
  - Spec: `docs/superpowers/specs/2026-11-30-p108-stale-p53-prompt-tests-design.md`. Plan: `docs/superpowers/plans/2026-11-30-p108-stale-p53-prompt-tests.md`.
