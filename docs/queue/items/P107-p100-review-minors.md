# P107 — P100 review minors

Status lives in the index (`../README.md`), not here.

## Why

P100's final review left three minor findings in the A-key alarm shortcut. None breaks the main path (A, then Enter, answers the newest alarm). Each one leaves a keyboard user stuck or lost for a moment.

## Sources

- `docs/superpowers/specs/2026-11-30-p100-keyboard-alarm-answer-design.md`
- `docs/queue/items/P100-keyboard-path-to-answer-an-alarm.md` (Log, "Final review")
- `web/src/ui/hub/useAlarmShortcut.ts`, `web/src/ui/hub/SourceTile.tsx`

## Decided

Owner approved adding it (2026-11-30). Low priority. Fix the three:

1. Checkboxes, radios and switches swallow A. The `TYPING` selector in `useAlarmShortcut.ts` covers every `input`; only text-like inputs (not checkbox, radio, range, button, submit or reset) should block A.
2. The "Press A to answer" band hint stays while `alarm.answering` is true, when A skips the disabled "Seen it" (with one alarm, A does nothing then).
3. After Enter answers an alarm, the "Seen it" button disables and focus falls to `<body>`, so a keyboard user loses their place.

## Open question

Where should focus go after an answer: the next open alarm's "Seen it", or the answered tile? And where when no alarm is left?

## Done when

- Each of the three has a test that failed first and now passes, and `cd web && npm test` passes.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-30: added via /superbrainstorming extend, from P100's final review (owner asked to queue it).
