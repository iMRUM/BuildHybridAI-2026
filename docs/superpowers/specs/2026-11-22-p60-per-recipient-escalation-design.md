# P60 — Per-recipient escalation outcome (design)

Approved by the owner 2026-11-22. Small change: short design.

## Session lines

- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P60` first.
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <this spec path>` in place of `superpowers:writing-plans`.

## Intent

P52's `escalationResult` is household-wide. With two backups and one reachable it is `sent`, and the alert detail says "Sent to your backup contacts" though one never got it. A caregiver may assume both were told. The detail must name who got it and who didn't.

## Goals

- Store the outcome for each backup contact on the event, keyed by uid.
- The alert detail names who got the alert and who didn't.
- A backup viewer sees their own outcome, not the household's.
- Fold in P52's deferred minors (below).

## Non-goals

- Per-recipient results for the primary push (`notifyResult` stays household-wide).
- The away digest wording (`web/src/inference/text/compact.ts`).

## Anti-goals

- The sweep must never resend: `escalatedAt` stays the handled marker.
- Never claim a send that reached no device.

## Approaches

- **Uids map on the event (picked).** `escalationRecipients: { [uid]: "sent" | "no-devices" | "failed" }`. The UI already loads backup display names by uid, so it can name people. It costs one small map per escalated event.
- **Counts only** (`reached: 1, of: 2`). Cannot say who, which is the item's point. Rejected.
- **Separate subcollection per recipient.** More reads and rules, for no gain at household scale. Rejected.

## Design

**Backend (`functions/src/notify.ts`).**
- Escalation kind only: keep each device's uid. After the multicast, each uid is
  - `sent` if any of its devices succeeded,
  - `no-devices` if it had no device with a token,
  - `failed` otherwise.
- In the no-devices path (no device at all), every recipient uid is `no-devices`.
- The map is written in the same batch as `escalatedAt` and `escalationResult`.
- The all-sends-failed path still releases the lease and throws (unchanged).
- The primary kind writes no map.
- `abandonEscalation` writes no map.

**Rules (`firestore.rules`).**
- `escalationRecipients` is allowed in `hasOnly`, absent at create, and Admin-only like `escalationResult`.
- Shape: null, or a map with `size() <= 50`.
- Members can still ack an event that carries it.

**Model (`web/src/rules/model.ts`).** `escalationRecipients?: Record<string, EscalationResult> | null`.

**UI (`web/src/ui/alerts/escalation.ts`, `Countdown.tsx`, `AlertDetail.tsx`).**
- `AlertDetail` passes backup contacts as `{ uid, name }`. The escalation input gains `recipients` (the map, or null).
- **Primary viewer:** when the map is present, its keys define who was tried. Names come from the profiles (an empty or missing name reads "a backup contact").
  - All `sent`: "Sent to Dana and Sam at 5:03 PM." (Oxford-style "A, B and C").
  - Mixed: "Sent to Dana at 5:03 PM. Couldn't reach Sam. Alerts aren't turned on on their phone." A failed send just says "Couldn't reach Sam." When both kinds are unreached, list each group with its reason.
  - None sent: the existing unreached lines, naming the people.
- **Backup viewer:** their own entry decides between "came to you" and "missed you" (`no-devices` → alerts off). If they are not in the map, fall back to the household result.
- **No map** (events from before P60, or the give-up `failed`): behave exactly as today.

**P52 minors.**
- `abandonEscalation` does not write `failed` when `ack != null` (guard plus test).
- A test: `failed` with no backups → "No backup contact yet".
- The `notifyEvent` docstring names the stamp and result fields for each kind.

## Done when

- Two backups, one reachable: the detail names who got it and who didn't. Tested in the UI line and in the backend map.
- Minors fixed, with tests.
- All of these pass:
  - `npm --prefix functions test`
  - `npm --prefix functions run test:emulator`
  - `npm --prefix web test`
  - `npm --prefix web run test:rules`
  - `npm --prefix web run build`
- Deployed `functions,firestore:rules` to `hearthguard-2026`.

## Left to the builder

Exact helper names, and test file placement following the existing `*.test.ts` and `*.emulator.test.ts` patterns.
