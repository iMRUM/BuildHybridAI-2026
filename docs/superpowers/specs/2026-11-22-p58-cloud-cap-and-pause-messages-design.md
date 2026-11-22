# P58: clear messages at the cloud cap and when paused (short design)

Queue item: `docs/queue/items/P58-clear-messages-at-the-cloud-cap-and-when.md`. A small change.

## Intent

P50 stops cloud AI in two ways: the daily limit for each browser (`CloudCaps`), and the owner's Remote Config kill switch (`cloud_enabled=false`, so `capLimits().enabled` is false). Both currently show misleading messages: tiles say "Cloud didn't answer", and the text features say "…Try again tomorrow" even for a pause. The owner, or a judge, must be able to tell at a glance which of the two is stopping the cloud.

## Goals

- **One shared answer.** A pure helper in `web/src/inference/router/cap.ts` gives `cloudStop(caps, atMs): "paused" | "limit" | null`. Paused wins over limit.
- **Two error kinds.** `CapReachedError` carries `kind: "limit" | "paused"`, and its message follows the kind:
  - limit: "Daily cloud limit reached on this laptop. It resets at midnight."
  - paused: "Cloud AI is paused by the owner."
  - Every place that throws it (`guardCall`, `assistant.ts`) passes the kind.
- **Router reasons.** The router and the audio path record `reason: "daily cloud cap"` or `reason: "cloud paused"`. This applies to vision `capped`, confirm `undecided` and audio `skipped`.
- **Tiles (`verdict.ts`).**
  - A confirm that is `undecided` for one of those reasons reads "Cloud limit reached, alert sent on-device" or "Cloud AI paused, alert sent on-device". Tone is warning.
  - Its badge is "cloud ?", not "cloud ✓". This fixes the existing wrong badge on undecided confirms.
  - Other undecided confirms keep "Cloud didn't answer".
  - An audio `skipped` or vision `capped` decision for those reasons becomes the tile's verdict, with the same wording minus the alert clause: "Cloud limit reached, sound not checked" / "Cloud AI paused, sound not checked", and "…, camera not checked" for vision. It is a verdict only when it is the newest decision for that source.
- **Hub banner.** A `CloudStopBanner` in `web/src/ui/hub` appears while `cloudStop` is non-null.
  - Limit: "Daily cloud limit reached on this laptop (N cloud calls). Cloud checks resume at midnight; on-device checks keep running."
  - Paused: "Cloud AI is paused by the owner. On-device checks keep running."
  - It re-reads the state on a short interval (about 30 s) and whenever router decisions change. It shows next to the existing banners in `HubScreen`.
- **Ask, digest and rule writer.** They show the new messages. The digest's "Couldn't get an answer: …" keeps the prefix with the new text. The rule writer already passes `CapReachedError.message` through.

## Non-goals

- **Timeline line.** The "cloud didn't answer, alert sent anyway" text comes from the saved Firestore event, which has no reason field. Changing it needs a `firestore.rules` change, which is outside this item's touches. It stays as it is and is noted for follow-up.
- **Phone alerts view and voice check-in** (`voice/index.ts`, `checkin/cloudCheckin.ts`). Their wording is only changed if they show `CapReachedError.message` directly, which follows for free.
- **Limits and counting.** No changes to the limits, the counting, or the Remote Config keys.

## Anti-goals

- Never say the cloud answered when it didn't. Never hide that an alert still went out on-device. Never claim frames left the home when none did.

## Approaches

1. **Tile text plus one hub banner (picked by the owner, 2026-11-22).** The banner says the state once and when it ends, and tiles keep a short line. This is clearest for judges, at the cost of a little extra UI.
2. **Tile text only.** Smallest change, but a stopped cloud goes unnoticed until a check runs.

## Tests (Done when)

- **Unit tests:**
  - `cloudStop`, and the `CapReachedError` message for each kind.
  - `verdict.ts` for capped and paused confirm, audio and vision.
  - The assistant throws the paused kind with `cloud_enabled=false`.
  - `writeRule` and `DigestCard` show the paused text, never "tomorrow".
  - Router and audio record the right reason.
  - `CloudStopBanner` renders each state and nothing when the cloud is fine.
- **Then:** the full `web` test suite, typecheck and lint.

## Left to the builder

- Exact component and file names.
- How the banner subscribes (interval and/or router stats).
- Small copy tweaks that keep the meaning.

## Session lines

- You are already in this item's isolated worktree. Do not create another worktree (skip superpowers:using-git-worktrees).
- When finishing, run `/pick done P58` first; it closes the item and then finishes the branch.
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute docs/superpowers/specs/2026-11-22-p58-cloud-cap-and-pause-messages-design.md` in place of `superpowers:writing-plans`.
