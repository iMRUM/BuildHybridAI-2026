# P61 — Say when the first alert reached no phone (short design)

Date: 2026-11-22. Queue item: `docs/queue/items/P61-say-when-the-first-alert-reached-no-phone.md`. Size: a small change.

## Intent

`notifyEvent` (kind `primary`) stamps `notifiedAt` even when no primary member's device holds a push token (`no-devices`). Nothing then tells the owner that no phone got the alert, so a fire can look "alerted" when nobody was told. P52 fixed the same blind spot for escalation; P61 does it for the first push.

## Goals

- Record, next to `notifiedAt`, whether the primary push reached a device.
- Say it on three screens (owner's choice, 2026-11-22): the alert detail, the alert feed, and a banner at the top of the hub.

## Non-goals

- Warning before any alert that no phone has alerts on (a setup check). Not this item.
- Per-recipient outcomes (P60) and the away digest (P59).
- Primary sends that all fail: the trigger already throws and retries, and there is no give-up path for the primary push, so there is no `"failed"` outcome here.

## Anti-goals

- The hub or a phone claiming an alert went out when it reached nobody.
- Resending the push: `notifiedAt` stays the handled marker.

## Approaches

- Server: same shape as P52 (decided in the item). A `notifyResult` field next to `notifiedAt`, written in the same batch. Not chosen: leaving `notifiedAt` unset on no-devices, because the trigger would keep retrying.
- Hub: **a banner at the top of the hub (owner's pick, 2026-11-22)**. Not chosen: a line on the event row in `EventTimeline.tsx`. It wouldn't clash with P58, but it is less noticeable. Cost of the banner: it sits in `HubScreen`, which P58 is editing (P58 adds a `CloudStopBanner` next to the existing banners), so expect a small merge there.

## Design

**Server (`functions/src/notify.ts`).** `KINDS.primary.resultField = "notifyResult"`. `markSent` writes `notifyResult: "sent" | "no-devices"` in the same batch as `notifiedAt` for the primary kind. The escalation path is unchanged. Add a type `PrimaryResult = "sent" | "no-devices"` for the stored value (`NotifyResult` is already taken by the function's return type).

**Rules (`firestore.rules`).** `notifyResult` works like `escalationResult`: absent at create, written only by the Admin SDK, optional on read and update, null or one of `"sent"` and `"no-devices"`. Members can still ack an event that carries it.

**Model (`web/src/rules/model.ts`).** `EventDoc.notifyResult?: "sent" | "no-devices" | null`. Events from before P61 don't have it, and the UI treats that as sent (says nothing).

**Helper (`web/src/ui/alerts`).** One pure function, `reachedNoPhone(ev)`, true when `notifyResult === "no-devices"`, shared by the three screens.

**Alert detail.** A warning line under the header: "No phone got this alert. Alerts aren't turned on on a main contact's phone." It is shown whatever the ack state.

**Alert feed.** A warn-styled badge on the row: "No phone alerted".

**Hub banner.** A new component in its own file (`web/src/ui/hub/NoPhoneBanner.tsx`), rendered with the hub's existing banners:
- It shows for the newest *open* alert (`isOpenAlert`: not acked, not dismissed, warning or critical) whose push reached no phone: "No phone got the last alert: {ruleName} — {room}, {time}. Turn on alerts on a phone so the next one reaches you."
- It has a "Dismiss" button that hides it for that event in this tab. A newer no-phone event shows it again.
- It goes away by itself once the event is acked (Seen or False alarm) from anywhere.
- It uses the events the hub already watches (`useEvents`), so no new Firestore reads.

**Queue.** Add `web/src/ui/hub` to P61's `touches` in the index. Before finishing, bring the branch up to date with master. If P58 has landed, resolve the `HubScreen` banner merge by keeping both banners.

## Left to the builder

The exact CSS (reuse `banner warn` from the hub and the alerts screen), test layout, and where in `HubScreen` the banner sits among the existing banners.

## Done when (from the item)

- A primary push that reaches no device is recorded in Firestore as `notifyResult: "no-devices"`, and the trigger does not resend it; tested (unit and emulator).
- The alert detail, the feed and the hub banner say no phone got the alert; tested.
- `npm --prefix functions test` and `test:emulator`, `npm --prefix web test`, `npm --prefix web run test:rules` and `npm --prefix web run build` pass. Deploy `functions,firestore:rules` (and Hosting when the env files are present) to `hearthguard-2026`.

## Chain instructions

- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P61` first.
- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute docs/superpowers/specs/2026-11-22-p61-first-alert-reached-no-phone-design.md` in place of `superpowers:writing-plans`.
