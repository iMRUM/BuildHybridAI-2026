# P56 — Better digest and Ask answers when Nano runs them

Status lives in the index (`../README.md`), not here.

## Why

P48's eval: on Gemini Nano the away digest and Ask-your-home pass only 25 of 46 graded cases (answers too long, invented dates or absence windows, "I don't know" skipped), while the cloud fallback (`gemini-3.5-flash-lite`) passes 23 of 23. With `PREFER_ON_DEVICE`, a judge whose Chrome has Nano sees the weaker answers, and prompt changes did not fix them.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §10.3 (text assistants with `PREFER_ON_DEVICE`)
- `docs/queue/items/P48-text-assistants-eval-digest-ask-rule-wri.md` (Log 2026-11-22: scores, Nano known limits)
- `tools/texteval/README.md`, `tools/texteval/results/2026-11-22-after-ask-fix-logs.json`, `tools/texteval/src/grade.ts` (`checkLog`)
- `web/src/inference/text/assistant.ts`, `web/src/inference/text/tidy.ts`, `web/src/ui/hub/digest/DigestCard.tsx`

## Decided

- Owner, 2026-11-22: queue it (from P48).
- Measure with `tools/texteval` on the quota project, free only until Mon 2026-11-23 23:59 PT; nothing runs on it after that. No eval traffic on `hearthguard-2026`.
- The answer keeps its "On-device / Cloud" label, so the owner always sees where it ran.
- The rule writer is out of scope (Nano passes 89/96 there).

## Open question

Which fix: check Nano's digest/Ask answer with fixed checks the app can run (length, markdown, greeting) and retry in the cloud when it fails; use the cloud for the digest only and keep Nano for Ask; or a shorter, stricter Nano-only prompt? What does each cost in latency and cloud calls, and what does the privacy note need to say?

## Done when

- The chosen change is merged with unit tests, and `npm --prefix web test` passes.
- A `tools/texteval` digest/Ask run, through the app's chosen path, scores at least 21/23 per repeat (Nano present), with results committed and scores in this Log and the knowledge log.
- The privacy note in `DigestCard` still matches what is sent to the cloud.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-22: added by `/superbrainstorming` extend, from P48's eval (Nano digest/Ask 25/46 vs cloud 23/23).
