# P110 — Hub band and tile colour agree with the card on a pending alarm

Short design (small change). Queue item: `docs/queue/items/P110-hub-band-and-tile-colour-agree-with-the.md`.

## Why

For a critical event still being checked in the cloud (`status: "pending"`), the camera card says "Checking in the cloud…" (P103), but the status band says "Answer it on the Kitchen tile", the tile is red and the answer buttons show. The hub contradicts itself (P91 anti-goal, extended by P103).

## Finding that settles question 1

A pending event has alerted nobody: the router emits `onConfirmed` (siren, sound on the device) only after the cloud confirms or fails open (`router.ts` `write`/`confirm`); `functions/src/notify.ts` pushes only `status === "confirmed"`; `escalate.ts` sweeps only confirmed events. So there is nothing to answer yet.

## Decided (owner, 2026-11-30)

1. **Pending critical = amber "Checking", not an alarm.** Band, tile colour, card tone: warning (amber). No answer buttons. Red and the buttons arrive when the cloud confirms (or the router fails open, which writes `confirmed`).
2. **Warnings on the card drop after `ALERT_WINDOW_MS` (10 min)**, the same window the tile uses. No hub answer path for warnings; the phone still answers them. A critical alarm still never drops until answered.

## Approaches

- **A (picked): amber "Checking" everywhere.** Matches what phones actually receive; small change in `hubState.ts` and `verdict.ts`.
- B: red and answerable while pending. Lets the owner dismiss early, but the hub says "alarm" before any phone was told. Rejected.
- Q2 alternative, a "Seen it" button for warnings on the tile: more UI and an Impeccable pass for little gain. Rejected.

## Design

- `alarmFor` (`hubState.ts`): an open critical event that is **not pending**. The answer buttons in `HubScreen.tsx` follow automatically.
- New helper `checkingFor(sourceId, events)` (or inline): the source's newest open critical pending event.
- `tileAlert`: `alarmFor` → `"critical"`; else a pending critical → `"warning"`; else unchanged (newest event, warning window).
- `hubStatus`: `alarms` counts only non-pending criticals. After the alarm branch, a pending critical gives `{ tone: "warn", headline: "Checking a possible <rule in room>…", detail: "Started <at>. The cloud is double-checking before it alerts your phones." }` (final wording through Impeccable `clarify`, per the owner's standing rule for UI copy; keep it plain). It sits before the hub-state checks, like the alarm.
- `leadEvent` (`verdict.ts`): first `alarmFor`'s event (keep P103's link: the card names what the buttons answer), then the newest pending critical (P43: a newer warning never hides a possible fire), then the newest event that is pending, an open alert **(warnings only while within `ALERT_WINDOW_MS` when `now` is given)**, or cooling (P99). Without `now` there is no window, as today.
- `fromEvent`: a pending critical reads "Checking in the cloud…" with tone `warning`; other pending events keep their severity tone.
- Move or share `ALERT_WINDOW_MS` so `verdict.ts` can use it without an import cycle (`hubState.ts` imports `verdict.ts`): define it in `verdict.ts` and re-export from `hubState.ts`.

## Tests (one per surface, pending critical case)

- `hubState.test.ts`: `alarmFor` returns null for a pending critical; `tileAlert` is `"warning"` for it and `"critical"` once confirmed; `hubStatus` gives the "Checking" warn band, and an alarm band once confirmed.
- `verdict.test.ts`: `tileVerdict`/`leadEvent` for a pending critical: "Checking in the cloud…", tone `warning`; a confirmed critical still leads over a newer pending one; an open warning older than 10 min no longer leads the card when `now` is given (critical still does).
- `cd web && npm test` passes.

## Non-goals

- No change to the router, functions, phone app or event schema. No new UI controls.

## Session lines

- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P110` first.
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute docs/superpowers/specs/2026-11-30-p110-pending-alarm-agrees-design.md` in place of `superpowers:writing-plans`.
