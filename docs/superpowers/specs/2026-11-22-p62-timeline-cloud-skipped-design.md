# P62 — Timeline names why the cloud was skipped (design)

Approved by the owner 2026-11-22. Small change; short design.

## Intent

When the daily cloud cap or the owner's pause (`cloud_enabled=false`) keeps a fire confirmation from reaching the cloud, the event timeline must say so instead of "cloud didn't answer". Tiles (P58/P63) and the decisions table (P66) already name the stop. The saved event did not, so the timeline could not.

## Goals / non-goals

- Goal: a capped or paused fire confirm reads "on-device → cloud limit reached, alert sent anyway" / "on-device → cloud AI paused, alert sent anyway" in the timeline, with the "On this laptop" badge (as P63 does on tiles).
- Goal: a genuine cloud failure keeps "on-device → cloud didn't answer, alert sent anyway" and the "Cloud didn't answer" badge.
- Non-goal: the digest/Ask wording, vision/audio skips (they create no event), the decisions table (P66 done).
- Anti-goal: opening any other event field to hub writes, or letting `cloudSkipped` be set outside the pending → confirmed write.

## Approaches

1. **Chosen:** store `cloudSkipped: "limit" | "paused"` on the event in the fail-open write; rules allow it only in that transition. Derive the timeline line from it.
2. Encode the stop in `alertText`: rejected, mixes UI text with data and the timeline cannot tell it apart reliably.
3. Infer from the local router decisions: rejected, the timeline reads Firestore events (other devices, reloads) and has no decisions.

## Design

- **Model** (`web/src/rules/model.ts`): `EventDoc.cloudSkipped?: CloudStop | null`.
- **Repo** (`web/src/rules/eventsRepo.ts`): `failOpenEvent(db, hid, id, alertText, stop?: CloudStop)` adds `cloudSkipped: stop` only when given.
- **Router** (`web/src/inference/router/router.ts`, port `failOpenEvent(id, alertText, stop?)`, `firebaseRouter.ts`): the cap path in `confirm` passes `cloudStop(caps, now()) ?? "limit"` (the same value it logs). The undecided/error paths pass nothing.
- **Rules** (`firestore.rules`): `isValidEvent` allows optional `cloudSkipped` in `["limit", "paused"]` (or null); `isValidNewEvent` refuses it; `isPrimaryEventUpdate` allows the key only when it was absent/null before, and `status` goes `pending` → `confirmed` in the same write. Rules tests: allowed with the transition; refused on create; refused without the transition (already confirmed); refused for a bad value; refused for a secondary.
- **UI**: `decisionPath` gets a new `PathKind` `"skipped"` (before the `fail-open` branch, when `e.cloudSkipped` is set), text as above. `PATH_BADGE.skipped = "on-device"`. `EventTimeline` `DETAILED` includes `"skipped"`. The no-router tile fallback (`fromEvent`) gets the on-device badge via `PATH_BADGE`.
- **Deploy**: `firebase deploy --only firestore:rules` to `hearthguard-2026` after the branch merges, with the owner's OK. The UI reaches users with the next hosting deploy.

## Left to the builder

Test file placement and exact case names; whether `cloudSkipped` CSS class needs styling (reuse `path-skipped` defaults).

## Done when

As the queue item: both timeline cases tested; `npm --prefix web run test:rules` covers the field; rules deployed to `hearthguard-2026`.

## Session lines

- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P62` first.
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of `superpowers:writing-plans`.
