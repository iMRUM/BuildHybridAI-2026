# P93: P87 review minors (short design)

Item: `docs/queue/items/P93-p87-review-minors.md`. A small change: five fixes a judge or guest can hit in the demo picker and the demo hub.

## Intent

P87's final review deferred five minors to land the picker before the deadline. Each is small, but each can show a judge a wrong clip, a lost camera, a lost selection, a hidden card or a 10 s wait.

- **Goals:** fix the five, each with a test that failed first.
- **Non-goals:** a new picker design, Firestore rules changes, a writeBatch rewrite of the repos.
- **Anti-goals:** the demo must never run a camera without its rule (rules are written before cameras), and the first-run marker (`baby-crying` override) must still be written last, so a cut-off seed finishes on the next run (P82).

## Approaches (item 5, the only open one)

1. **Parallel writes in ordered phases (picked, my call).** Each phase sends its writes together with `Promise.all`; the phases keep today's order. About 5 round trips instead of about 40. No repo or rules changes.
2. **One Firestore `writeBatch`.** Atomic, one round trip, but the repos validate through `getDoc` reads (`saveSource`, `updateCustomRule`). It would need new batch-aware writers, and the rules would check every doc in one request. More code for little extra speed.
3. **Progress only ("Setting up 5 of 13…").** Honest, but it leaves the 10 s wait. It stays the fallback if parallel writes still miss 3 s on hosting.

## Design

1. **Restart during a restart (`web/src/ui/hub/useHubSources.ts`).** A `retry` that arrives while `rt.restarting` sets `rt.retryPending` instead of being dropped. When the running restart ends, one more restart runs if it is pending (several pending retries merge into one). This replaces the special case for a webrtc `ended`, which then becomes "pending".
2. **Guest's own cameras on a demo rule (`web/src/demo/seed.ts`).** A demo rule's sources become the guest's own (non-demo, non-retired) ids already on it, plus the picked demo cameras of its group. When the group has no picked camera, the rule is deleted only if no guest camera is left on it. Otherwise its sources are set to the guest's cameras. A rule whose sources are `"all"` keeps `"all"` and is never deleted.
3. **Concurrent applies (`seed.ts`).** A call made while one runs for the same household no longer joins it. It queues one follow-up run with the latest ids (last call wins), and every waiting caller resolves when the follow-up finishes.
4. **Sticky bar covers a card (`web/src/demo/demo.css`).** `html:has(.demo-picker) { scroll-padding-bottom: … }` sized to the bar (taller on a phone, where the note wraps above). Focus and scroll-into-view then stop above the bar. Test: a CSS-text test (as `ui/shell/*.test.ts` do), plus a Playwright check that tabbing to a bottom-row card leaves it uncovered.
5. **Setup speed (`seed.ts`).** The phases are: overrides and settings/presence in parallel, then the marker last. Next, every picked group's rule read and write in parallel. Then every camera save in parallel. Last, unpicked camera and rule deletes in parallel. Test: with writes held back, all 13 camera saves start before any finishes. Measurement: a fresh guest's select-all apply on the hosted demo, timed after the branch lands on master and hosting deploys from master. If it is over 3 s, the Start button shows progress ("Setting up 5 of 13…").

## Left to the builder

The exact scroll-padding value, the test shapes, and how the pending-run promise is wired.

## Session lines

- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- When the chain reaches `superpowers:finishing-a-development-branch`, run `/pick done P93` first.
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute docs/superpowers/specs/2026-11-30-p93-p87-review-minors-design.md` in place of `superpowers:writing-plans`.
- UI work (the picker CSS) gets the fitting Impeccable command (owner rule).
