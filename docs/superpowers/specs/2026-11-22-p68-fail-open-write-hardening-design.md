# P68: Fail-open write hardening (P62 minors), design

Small change. Queue item: `docs/queue/items/P68-fail-open-write-hardening-p62-minors.md`.

## Intent

P62 added `cloudSkipped` ("limit" | "paused") to events. Its final review left four gaps. None shows up today, but each could make the timeline wrong after a later change or a bad deploy order. This item closes them without changing behavior anyone sees today.

## Goals

1. **Retry is tested.** If the rules refuse the capped write `failOpenEvent(id, text, stop)`, `confirm` throws, and the existing outer `catch` in `router.ts` retries `failOpenEvent(id, localText)` without the stop. The clip and the alert then fire once, with the same alert text. A router test pins this down (first `failOpenEvent` call rejects, second has no stop, `onConfirmed`/emit fires exactly once with `localText`). The retry keeps the alert text unchanged (open question answered: yes, it is the same `localText`).
2. **Doc comment.** `failOpenEvent` in `web/src/rules/eventsRepo.ts` says it covers both cases: the cloud did not answer, and (with `stop`) the daily cap or the owner's pause kept the cloud from being asked.
3. **Unknown value fallback.** `decisionPath` uses `SKIPPED[e.cloudSkipped] ?? "cloud skipped"`, so a value the client does not know (a newer client or rules) reads "on-device → cloud skipped, alert sent anyway" and never "undefined". Tested in `decisionPath.test.ts`.
4. **Rules refuse a verdict plus a skip reason.** In `isPrimaryEventUpdate`, the `cloudSkipped` branch also requires `request.resource.data.get("cloud", null) == null`. A write that sets a non-null `cloudSkipped` together with a `cloud` verdict is denied. `cloudSkipped: null` alongside a verdict stays allowed, because a null skip reason is harmless and keeps the check narrow. New cases in `web/test/firestore.rules.test.ts`.
5. `npm --prefix web test` and `npm --prefix web run test:rules` pass. Firestore rules deploy to `hearthguard-2026` with the owner's OK. Hosting does not need a deploy: the client changes only touch fallback text and a comment, and no existing value reaches them.

## Non-goals

- No change to the router's control flow: the retry already exists.
- No new `cloudSkipped` values. No UI change for the known values.

## Approaches

- **Chosen:** test the existing outer-catch retry, plus three targeted edits (comment, `??` fallback, one rule condition).
- Rejected: an explicit inner try/catch in the capped branch that retries without the stop. It duplicates the outer catch, and the outer catch already gives the right result.
- Rejected for the rules: a whole-document invariant (`cloud == null || cloudSkipped == null`) on every update. Narrower to check only when `cloudSkipped` changes, because neither field can change after it is set.

## Process lines

- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P68` first.
- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute docs/superpowers/specs/2026-11-22-p68-fail-open-write-hardening-design.md` in place of `superpowers:writing-plans`.
