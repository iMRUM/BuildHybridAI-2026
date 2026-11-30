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
- 2026-11-30: done (session 490a5274-9edb-49f5-bbde-7f2deda3eff2). Owner chose focus on the answered card (not the next alarm's "Seen it", so a double or held Enter can't answer a second alarm). (1) Only text-like inputs block A: checkbox, radio, range, button, submit, reset, color, file and image inputs no longer do; an unknown type still blocks (`useAlarmShortcut.ts`, 2 tests, the checkbox one failed first). (2) "Press A to answer" is hidden while the answer saves (failed first). (3) The tile `<article>` has `tabIndex={-1}`; "Seen it" or "False alarm" pressed with focus inside the answers moves focus to the card before answering (2 tests failed first; plus a failed-save guard and a two-camera re-sort guard that copies Chromium's focus drop on a moved node; React 19's commit `restoreSelection` puts focus back, so no code was needed there). Harden: the card's ring sits on `--bg`, 4.30:1 light, 8.83:1 dark; real Chromium shows it after Enter, not after a mouse click, no layout shift. `cd web && npm test`: 185 files, 2735 passed + 1 expected fail; `tsc --noEmit` clean. Final review (fresh reviewer, opus): 0 Critical; its 1 Important (focus lost on re-sort) disproved by the guard test and React's source. Deferred minors: clicking blank card space focuses the article (no ring); after a failed save with several alarms, A goes to the newest, not this card's; no test that a click outside the answers leaves focus alone. Spec `docs/superpowers/specs/2026-11-30-p107-p100-review-minors-design.md`, plan `docs/superpowers/plans/2026-11-30-p107-p100-review-minors.md`.
