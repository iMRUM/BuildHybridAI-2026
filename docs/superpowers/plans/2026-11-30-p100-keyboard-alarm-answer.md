# P100 Keyboard Alarm Answer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pressing `A` on the hub moves focus to the newest open alarm's "Seen it" button, and `Enter` answers it. It never fires while the user is typing or a dialog is open.

**Architecture:** A small DOM-level hook, `useAlarmShortcut`, listens for `keydown` on `document`. It finds alarm answer buttons by a data attribute that `SourceTile` puts on "Seen it" (`data-alarm-seen` plus `data-alarm-at`), so the hook needs no event data. `HubScreen` calls the hook once. `SourceTile` adds the data attributes, `aria-keyshortcuts="A"`, and an `aria-hidden` hint in the alarm band.

**Tech Stack:** React + TypeScript (Vite), Vitest + Testing Library (jsdom).

**Spec:** `docs/superpowers/specs/2026-11-30-p100-keyboard-alarm-answer-design.md`

## Global Constraints

- The key is `a` or `A`; ignored with Ctrl, Meta or Alt held, and on `event.repeat`.
- Ignored when the target or `document.activeElement` is, or is inside, `input`, `textarea`, `select` or `[contenteditable]` (any value except `"false"`).
- Ignored while `dialog[open]` or `[aria-modal="true"]` is in the document.
- Order: newest `data-alarm-at` first (a missing or empty value sorts last). When focus is already on an alarm's answers, `A` moves to the next alarm, wrapping around.
- Hint copy, exact: `Press A to answer`. It is `aria-hidden="true"` and hidden under `@media (hover: none)`.
- "Seen it" gets `aria-keyshortcuts="A"`.
- UI copy in English. No automatic focus move on a new alarm.

## Review Focus

- A disabled "Seen it" (the answer is in flight) must be skipped; `A` must not focus a disabled button. Test in Task 1.
- `A` typed into the Ask box must still type the letter. Test in Task 2 (a HubScreen integration test with the digest Ask input).
- A `<select>` or a `contenteditable` focused: `A` does nothing. Test in Task 1.
- The `role="alert"` band's accessible text must not gain the hint (announced once). Test in Task 2.
- The listener is removed on unmount (no leak across hub remounts). Test in Task 1.

---

### Task 1: `useAlarmShortcut` hook

**Files:**
- Create: `web/src/ui/hub/useAlarmShortcut.ts`
- Test: `web/src/ui/hub/useAlarmShortcut.test.tsx`

**Interfaces:**
- Produces: `export function useAlarmShortcut(): void`. It attaches and detaches a `document` keydown listener. It reads buttons matching `button[data-alarm-seen]:not(:disabled)`, sorted by `Number(el.dataset.alarmAt)` descending (NaN last). "Already on an alarm" means `document.activeElement` is inside `el.closest('.tile-answers')` of one of them.
- Produces: `export const ALARM_SEEN_ATTR = "data-alarm-seen"` and `export const ALARM_AT_ATTR = "data-alarm-at"`, for SourceTile to use.

- [ ] **Step 1: Write the failing tests.** Render a tiny harness component that calls the hook and renders fixture markup: two `.tile-answers` groups, each with a `Seen it` button (`data-alarm-seen`, `data-alarm-at` = 1000 and 2000), plus an `<input aria-label="Ask">`, a `<select>`, and a `<div contenteditable>`. Tests:
  - `A focuses the newest alarm's Seen it`: `fireEvent.keyDown(document.body, { key: "a" })`, then `document.activeElement` is the at=2000 button, and the event was default-prevented (check `fireEvent` returns `false`).
  - `A again cycles to the next alarm and wraps`: three presses, then focus is on 2000, then 1000, then 2000.
  - `ignored while typing`: focus the input; `fireEvent.keyDown(input, { key: "a" })` leaves focus on the input and returns `true`. The same for the select and the contenteditable.
  - `ignored with a modifier or on repeat`: `{ key: "a", ctrlKey: true }`, `{ metaKey: true }`, `{ altKey: true }`, `{ repeat: true }`: focus doesn't move.
  - `ignored while a dialog is open`: add `<div aria-modal="true">`; no move.
  - `skips a disabled Seen it`: disable the 2000 button; `A` focuses 1000.
  - `no alarm, no-op`: with no `[data-alarm-seen]`, the event isn't prevented.
  - `removes its listener on unmount`: unmount, then press `A`; nothing focused, not prevented.
- [ ] **Step 2: Run them to see them fail.** `cd web && npx vitest run src/ui/hub/useAlarmShortcut.test.tsx`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement** `useAlarmShortcut` in `web/src/ui/hub/useAlarmShortcut.ts`, with a `useEffect` that has an empty dependency array. Call `preventDefault()` only when focus actually moves.
- [ ] **Step 4: Run them to see them pass.** Same command. Expected: all PASS.
- [ ] **Step 5: Commit.** `git add web/src/ui/hub/useAlarmShortcut.ts web/src/ui/hub/useAlarmShortcut.test.tsx && git commit -m "feat(P100): A key jumps to the newest alarm's Seen it"`

### Task 2: Wire into SourceTile and HubScreen, hint, focus check

**Files:**
- Modify: `web/src/ui/hub/SourceTile.tsx` (alarm band ~218-235; "Seen it" button ~249)
- Modify: `web/src/ui/hub/HubScreen.tsx` (call the hook beside the autoplay-unlock effect, ~line 296)
- Modify: `web/src/ui/hub/hub.css` (after `.band-part`, ~line 201)
- Test: `web/src/ui/hub/HubScreen.test.tsx` (next to the test at line 117)

**Interfaces:**
- Consumes: `useAlarmShortcut()`, `ALARM_SEEN_ATTR` and `ALARM_AT_ATTR` from Task 1.

- [ ] **Step 1: Write the failing tests** in `HubScreen.test.tsx`, reusing the fixture of the test at line 117 (one alarming tile):
  - `P100: A then Enter answers the alarm from the keyboard`: `fireEvent.keyDown(document.body, { key: "a" })`. Then `document.activeElement` has the name "Seen it" inside that tile, and has `aria-keyshortcuts="A"`. Clicking the focused button (Testing Library's stand-in for Enter) calls the ack dependency with `"seen"`.
  - `P100: the band shows the hint, hidden from screen readers`: the tile's `role="alert"` element contains the text `Press A to answer` inside an `aria-hidden="true"` element. Its accessible text, from `toHaveTextContent` on the parts that aren't hidden, doesn't include "Press A": check that `within(alert).queryByText("Press A to answer", { ignore: '[aria-hidden="true"] *' })` doesn't find it, or check the hint's `aria-hidden` directly.
  - `P100: typing "a" in the Ask box stays in the Ask box`: render with the digest (as in the test at line 254). Focus the Ask input, `fireEvent.keyDown(ask, { key: "a" })`, and focus stays on the Ask input.
- [ ] **Step 2: Run them to see them fail.** `cd web && npx vitest run src/ui/hub/HubScreen.test.tsx -t P100`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - "Seen it" gets `{...{[ALARM_SEEN_ATTR]: ""}}`, `data-alarm-at={alarm.at ?? ""}` and `aria-keyshortcuts="A"`.
  - The band gets `<span className="band-key-hint" aria-hidden="true">Press A to answer</span>` after `.band-text`, rendered only when `alarm` is set.
  - `HubScreen` calls `useAlarmShortcut()`.
  - CSS: `.band-key-hint { white-space: nowrap; opacity: 0.85; font-size: 0.85em; }` and `@media (hover: none) { .band-key-hint { display: none; } }`. Match the band's existing type tokens if `hub.css` uses variables there.
- [ ] **Step 4: Run them to see them pass,** then run the whole suite. `cd web && npx vitest run src/ui/hub/HubScreen.test.tsx -t P100`, then `cd web && npm test`, then `npx tsc --noEmit -p .`. Expected: all pass, no type errors.
- [ ] **Step 5: Focus-ring check (Impeccable `harden`).**
  - Check the contrast of the global `:focus-visible` ring (`--accent-line`, `styles.css:119`) against the critical tile's background and the red `.primary` button, in both themes. It needs 3:1 (WCAG 1.4.11).
  - If it fails, add a `.tile.alert-critical .tile-answers button:focus-visible` override in `hub.css` using an existing token that passes.
  - Record the measured ratios in the commit message.
- [ ] **Step 6: Commit.** `git add web/src/ui/hub && git commit -m "feat(P100): Seen it carries the A shortcut; band hint; hub wires it"`

### After the tasks

The hosted keyboard-only check happens after the branch lands on master and is deployed (deploy from master only). It is part of `/pick done P100`'s verification. Run it with Playwright on the hosted demo: Try the demo, wait for the fire alarm, press `A`, then `Enter`, and see the alarm answered.
