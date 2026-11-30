# P100: Keyboard path to answer an alarm (short design)

Queue item: `docs/queue/items/P100-keyboard-path-to-answer-an-alarm.md`. Size: a small change.

## Intent

P91's critique (persona "Alex, power user") found that a keyboard user can't get to an alarm's answer buttons ("Seen it", "False alarm", "Stop siren") without tabbing through the header, the rules column and earlier cards. The owner asked for a fast keyboard path that never interrupts someone typing.

## Goals

- A new alarm can be answered from the keyboard in two key presses: `A`, then `Enter`.
- Focus is visible on the answer buttons, including on the red alarm card.
- Screen readers still announce the alarm once (the existing `role="alert"` band).

## Non-goals and anti-goals

- No automatic focus move when an alarm arrives (the owner chose this). An automatic move could let a stray `Enter` or `Space` answer an alarm by accident, and it would make screen readers read the alarm a second time.
- Never act on `A` while the user is typing (the rule editor, the Ask box, any input, textarea, select or contenteditable) or while a dialog is open. (Decided in the item.)

## Approaches

- **A. Shortcut key, no automatic focus (picked).** `A` moves focus to the newest open alarm's "Seen it". It can't answer an alarm by accident, and the alarm is still announced once.
- B. Automatic focus when the user is idle: one key press to answer, but risks an accidental answer and announces the alarm twice.
- C. Both A and B: fastest, but carries B's risks.

## Design

- **Key handler** (`HubScreen.tsx`, a `keydown` listener on `document`, active only while at least one alarm card is showing):
  - Acts on `a` or `A` with no Ctrl, Meta or Alt, and not on key repeat.
  - Ignored when the event target, or `document.activeElement`, is an `input`, `textarea`, `select` or `[contenteditable]`, or sits inside one.
  - Ignored while a dialog is open (`dialog[open]` or `[aria-modal="true"]`).
  - On a match, `preventDefault()`, then focus the "Seen it" button of the newest open alarm. Alarm cards already sort first since P91; "newest" is the alarm event's `createdAt`.
  - **Two or more alarms:** if focus is already inside an alarm's answers, `A` moves to the next alarm, newest to oldest, wrapping around.
  - Answering takes the card out of the alarm state. Where focus goes after that is left to the browser: no extra focus management.
- **Discoverability:**
  - Each "Seen it" button gets `aria-keyshortcuts="A"`.
  - The alarm band shows a small hint, "Press A to answer". The hint is `aria-hidden`, so the `role="alert"` announcement stays as it is now (announced once). It is hidden under `@media (hover: none)`, where there's usually no keyboard.
- **Focus visibility:** answer buttons use the global `:focus-visible` ring (`--accent-line`). Check its contrast on the critical card and on the red `.primary` button with the Impeccable `harden` pass. Adjust in `hub.css` only if it fails WCAG 1.4.11 (3:1).
- **Tests** (Vitest and Testing Library, next to the existing hub tests):
  - `A` focuses the newest alarm's "Seen it", and `Enter` answers it.
  - A second `A` cycles to the next alarm.
  - `A` typed into the Ask box (and into an input in the rule editor) types the letter and does not move focus.
  - `A` does nothing while a dialog is open, or with a modifier key held.
  - With no alarm, `A` does nothing.
  - The hint is `aria-hidden`, and `role="alert"` content is unchanged.

## Left to the builder

- The exact hint styling, matching `.band-part` text.
- Whether the handler lives in a small `useAlarmShortcut` hook. Builder's call; a hook is likely cleaner for testing.

## Done when (from the item)

From the keyboard alone, a new alarm can be answered in one or two key presses without breaking typing elsewhere; focus is visible; the alarm is announced once; tests cover focus behaviour, including typing in the Ask box; the `web/` tests pass; checked keyboard-only on the hosted demo.

## Process lines for the chain

- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P100` first.
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of `superpowers:writing-plans`.
- UI item: run the Impeccable `harden` command on the change.
