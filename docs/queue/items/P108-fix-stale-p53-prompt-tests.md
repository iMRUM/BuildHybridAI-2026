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
