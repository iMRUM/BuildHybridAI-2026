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
