# P107: P100 review minors (short design)

Queue item: `docs/queue/items/P107-p100-review-minors.md`. Size: a small change.

## Intent

P100 added the A key: it focuses the newest open alarm's "Seen it", and Enter answers it. Its final review left three minor gaps, and each one leaves a keyboard user stuck or lost for a moment. This item closes them without changing the main path.

## Goals

1. A works when focus is on a checkbox, radio, switch, range or button.
2. The "Press A to answer" hint is shown only while A can reach that alarm's "Seen it".
3. After an answer from the keyboard, focus stays on the answered camera's card instead of falling to `<body>`.

## Non-goals and anti-goals

- No automatic focus move to another alarm (P100's decision still holds). A double or held Enter must never answer a second alarm.
- Text entry still blocks A: text-like inputs, textarea, select and contenteditable. Dialogs still block it too.

## Approaches

For the focus target after an answer (the open question):

- **A. The answered tile (picked by the owner, 2026-11-30).** The tile's `<article>` takes focus, and A moves on to the next alarm. Nothing can answer a second alarm by accident, and if the save fails the buttons come back right next to focus.
- B. The next alarm's "Seen it": fastest, but a double or held Enter answers the next alarm.
- C. The next alarm's card: safe, but focus jumps away from the card the user just answered.

Fixes 1 and 2 have one sensible way each (below).

## Design

1. **Typing check** (`useAlarmShortcut.ts`): `TYPING` no longer matches every `input`. An input blocks A only when its type is text-like: `text`, `search`, `email`, `url`, `tel`, `password`, `number`, the date and time types, or an input with no type or an unknown type. `checkbox`, `radio`, `range`, `button`, `submit`, `reset`, `color`, `file` and `image` no longer block. `textarea`, `select` and contenteditable still block. (Builder's call: an exclusion list on `input`, so an unknown type stays safe.)
2. **Hint** (`SourceTile.tsx`): render the "Press A to answer" span only when `alarm && !alarm.answering`.
3. **Focus after an answer** (`SourceTile.tsx`): the tile's `<article>` gets `tabIndex={-1}` and a ref. When "Seen it" or "False alarm" is activated while focus is inside `.tile-answers`, focus moves to the article first, and then `onAnswer` runs. A mouse click also moves focus, which is harmless: `:focus-visible` shows no ring after a pointer click. The article already carries `aria-label="<name>, <room>"`, so a screen reader names it. Pressing A from the article goes to the newest open alarm, as from anywhere else.

## Tests (each fails before its fix)

- `useAlarmShortcut.test.tsx`: A pressed with focus on a checkbox (and on a radio) focuses "Seen it". A pressed in a text input still does nothing (that test already exists; keep it).
- `SourceTile` or `HubScreen` test: while `answering` is true, the hint is not rendered.
- `HubScreen.test.tsx`: A, then Enter on "Seen it", leaves `document.activeElement` on that tile's `<article>`, not `<body>`.
- `cd web && npm test` passes.

## Left to the builder

- Whether the focused article needs its own focus-ring style. The global `:focus-visible` ring probably covers it; check it with the Impeccable `harden` pass.

## Process lines for the chain

- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P107` first.
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of `superpowers:writing-plans`.
- UI item: run the Impeccable `harden` command on the change.
