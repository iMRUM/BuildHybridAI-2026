# P100 — Keyboard path to answer an alarm

Status lives in the index (`../README.md`), not here.

## Why

P91's Impeccable critique (2026-11-29, persona "Alex, power user") found that when an alarm arrives on a hub card, nothing moves focus to it. To answer it from the keyboard ("Seen it" / "False alarm" / "Stop siren"), you have to tab through the rules column and every earlier card. The alarm band is announced (`role="alert"`), but you can't act on it. The owner asked to queue it.

## Sources

- `web/src/ui/hub/SourceTile.tsx` (`.tile-answers`, the alarm band) and `web/src/ui/hub/HubScreen.tsx` (alarming cards sort first since P91; `answer`)
- `docs/design/p91-camera-card-critique.md` (persona red flags, and the disposition row "No keyboard path to answer an alarm")
- `docs/design/brief.md` (one loud thing on the hub; motion and focus rules)
- The Impeccable design skill (`impeccable:impeccable`, `harden` or `audit`)

## Decided

- It must not steal focus from someone typing (the rule editor, the Ask box, a dialog).

## Open question

Should a new alarm move focus to its "Seen it" button, or offer a shortcut (e.g. a skip link or a key) that jumps to the newest unanswered alarm? And what happens when two alarms arrive together?

## Done when

- From the keyboard alone, a new alarm can be answered in one or two key presses, without breaking typing in progress elsewhere.
- Focus is visible on the answer buttons, and screen readers announce the alarm once.
- Tests cover the focus behaviour, including a user typing in the Ask box when the alarm arrives.
- The `web/` tests pass.
- It has been checked on the hosted demo with the keyboard only.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-29: added via /superbrainstorming extend, from P91's Impeccable critique (owner asked to queue it).
- 2026-11-30: done (session 60016df5-5eb7-4904-848b-4fde7f84aed3). Owner chose a shortcut key over automatic focus. Pressing **A** focuses the newest open alarm's "Seen it", and Enter answers it. A again moves to the next alarm, newest first, wrapping around. A is ignored while typing (input, textarea, select, contenteditable), in an open dialog or the Rules drawer, with focus in an inline dialog, with Ctrl/Alt/Meta held, and on key repeat. It works on a Hebrew layout (the A key by `code`). "Seen it" has `aria-keyshortcuts="A"`. The band shows "Press A to answer", `aria-hidden` so the alert is still read once, and hidden on `hover: none` screens. Focus ring checked (Impeccable harden): the answers sit on `--card`, ring 4.84:1 light, 8.19:1 dark, no change. New `web/src/ui/hub/useAlarmShortcut.ts` (12 tests), 3 HubScreen tests (A then Enter answers; hint aria-hidden; typing "a" in the Ask box stays there). `cd web && npm test`: 184 files, 2615 passed + 1 expected fail; `tsc --noEmit` clean. Final review (fresh reviewer): 0 Critical; fixed the Rules-drawer escape (Important) and the Hebrew layout (re-graded Important). Deferred minors: checkboxes and switches swallow A; the hint stays during the short "answering" window; focus falls to `<body>` after Enter (A still works from there). Spec `docs/superpowers/specs/2026-11-30-p100-keyboard-alarm-answer-design.md`, plan `docs/superpowers/plans/2026-11-30-p100-keyboard-alarm-answer.md`. The hosted keyboard-only check follows the merge and a hosting deploy from master.
- 2026-11-30: hosted check. Hosting deployed from master `af3b963`; the live bundle has "Press A to answer" and `data-alarm-seen`. In Playwright on https://hearthguard-2026.web.app/hub (demo household, cloud checks allowed): the Living room "Unattended fire" alarm showed "Press A to answer" (`aria-hidden="true"`) and "Seen it" had `aria-keyshortcuts="A"`. With focus on `<body>`, pressing `a` focused that "Seen it" (`:focus-visible`, a 2px solid `#a85b0c` ring), and `Enter` answered it: the band and the answer buttons were gone 4 s later. Done when: met.
