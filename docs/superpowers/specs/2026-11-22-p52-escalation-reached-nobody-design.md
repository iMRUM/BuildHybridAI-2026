# P52 — Say when escalation reached nobody (design)

Approved by the owner 2026-11-22. Small change.

## Intent

`notifyEvent` stamps `escalatedAt` even when no secondary device holds a push token
(`"no-devices"`), so the alert detail says "Sent to Dana at 5:55 PM" when nothing arrived.
In a safety app, saying help was sent when it wasn't is the worst kind of wrong. The phone
must tell the truth, and the sweep must still not resend every minute.

## Goals / non-goals

- Goal: Firestore records whether an escalation reached a device; the alert detail says
  "Couldn't reach …" when it didn't, and "Sent to … at …" only when a push went out.
- Goal (builder's call, approved): an escalation the sweep abandons (10 min of failures) is
  also recorded, so the UI stops showing "Sending to Dana…" for up to an hour.
- Non-goal: the primary push (`notifiedAt`) has the same blind spot; not changed here
  (noted as possible follow-up).
- Anti-goal: the sweep re-sending, or a primary's later ack being rejected by rules.

## Approaches

1. **Chosen: keep `escalatedAt` as the handled marker, add `escalationResult`** next to it,
   written in the same batch. The sweep query (`escalatedAt == null`) and the no-resend
   guarantee are untouched; the client reads one more field.
2. Stop stamping `escalatedAt` on no-devices and rely on the claim doc: the sweep would
   re-read the event every minute for an hour, and clients cannot read `pushClaims`. Rejected.
3. A sentinel value in `escalatedAt`: breaks its timestamp type everywhere. Rejected.

## Design

- **functions/src/notify.ts:** escalation `markSent` also writes
  `escalationResult: "sent"` or `"no-devices"` (primary kind unchanged).
  `abandonEscalation`, when it changes the claim, also sets `escalationResult: "failed"` on
  the event (in the same transaction; leaves `escalatedAt` null).
- **firestore.rules:** `escalationResult` is an optional key on events,
  `in ["sent", "no-devices", "failed"]` or absent/null; absent at create; never in a
  primary's or secondary's update key set (Admin SDK only). Primary ack after escalation
  must still pass `isValidEvent`.
- **web/src/rules/model.ts:** `EventDoc.escalationResult?: "sent" | "no-devices" | "failed" | null`.
- **web/src/ui/alerts/escalation.ts:** new input `result`; new line kinds
  `unreached` (primary viewer: no-devices or failed) and `missed-you` (secondary viewer).
  Missing result on an escalated event keeps today's behaviour (legacy events).
  A `failed` result with `escalatedAt` null also ends the countdown/"Sending…".
- **Copy (Countdown.tsx):**
  - sent: "Sent to Dana at 5:55 PM." (unchanged)
  - no-devices, primary: "Couldn't reach Dana. Alerts aren't turned on on their phone."
  - failed, primary: "Couldn't reach Dana."
  - no-devices/failed, secondary viewer: "Nobody answered in time, but this didn't reach
    your phone. Alerts are off on it." (for failed: "…didn't reach your phone.")
  - several backups → "your backup contacts"; no backup at all → existing "No backup contact yet".
- **escalate.ts:** count `no-devices` separately from `sent` in `SweepCounts` (builder's call,
  for honest logs).

## Done when

- Unit + emulator tests: no-devices escalation writes `escalationResult: "no-devices"` and
  `escalatedAt`, and a second sweep does not resend; abandon writes `"failed"`; rules allow a
  primary ack on an event carrying `escalationResult` and reject a client writing it.
- Web tests for each copy line; `functions` tests, `cd web && npm test`, `npm run build` pass.
- Deployed to `hearthguard-2026` (functions + firestore rules).

## Left to the builder

Test layout, exact helper names, whether `whoOf` is reused for the "Couldn't reach" line.

## Chain instructions

- When reaching superpowers:finishing-a-development-branch, run `/pick done P52` first.
- You are already in this item's isolated worktree. Do not create another worktree (skip superpowers:using-git-worktrees).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute docs/superpowers/specs/2026-11-22-p52-escalation-reached-nobody-design.md` in place of `superpowers:writing-plans`.
