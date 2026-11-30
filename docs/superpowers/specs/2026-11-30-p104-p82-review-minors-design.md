# P104 — P82 review minors (design)

Approved by the owner 2026-11-30. Small change. Queue item: `docs/queue/items/P104-p82-review-minors.md`.

## Intent

P82's final whole-branch review left three minor findings in the "demo ended" flow and the dev clip
server. None shows today; the first guards against signing out the wrong user (for example a new
guest during "Restart the demo") when an old guest's household is swept.

## Goals

1. **`expireDemo` acts only for the swept guest.** Signature `expireDemo(sweptUid, deps?)`, where
   `deps = { currentUid(): string | null | undefined; signOut(): Promise<void> }` (defaults read
   `auth.currentUser?.uid` and call Firebase `signOut`).
   - current user is the swept guest: set the "demo ended" notice and sign out (as today).
   - nobody signed in: set the notice, no sign-out.
   - someone else signed in: do nothing (no notice, no sign-out). *Claude's call:* the notice
     belongs to the swept guest, and would be wrong for a new guest or a Google user.
   - `useHousehold` passes the swept uid (`uid`). Tests in `web/src/demo/useDemo.test.tsx` and
     `web/src/household/useHousehold.test.ts`.
2. **P82 tests in `web/src/auth/SignIn.test.tsx` reset the shared demo store in `afterEach`**
   (`clearDemoError()` and `clearDemoExpired()`), and the end-of-test resets are removed. Fail-first
   evidence: a deliberate early throw in one P82 test makes a later test fail on the leaked
   `expired` flag before the change, and not after; recorded in the item Log, not committed.
3. **Dev clip middleware (`web/vite/demoClips.ts`)**: stat the file for its size and read only the
   bytes served (`createReadStream` with `start`/`end`); HEAD gets the same status and headers with
   no body; responses carry `Last-Modified` (file mtime) and `ETag` (weak, from size and mtime); an
   `If-Range` that matches neither the ETag nor the Last-Modified date gets the whole file (200)
   instead of the range. Tests in `web/vite/demoClips.test.ts`.

## Non-goals

- Hosted behaviour (Firebase Hosting serves the clips in production; this is dev only).
- Any visible UI change.

## Approaches

One sensible way: these are decided fixes in existing code. Alternatives considered and dropped:
guarding sign-out only in `useHousehold` (the effect cleanup already does; the review asks for the
guard where sign-out happens); replacing the dev middleware with `sirv`/static serving (would lose
the `p53/` mapping and the catalog allow-list).

## Done when

Each of the three has a test that failed first and now passes, and `cd web && npm test` passes.

## Chain instructions

- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P104` first, which
  closes the item and then finishes the branch.
- You are already in this item's isolated worktree. Do not create another worktree (skip
  `superpowers:using-git-worktrees`).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of
  `superpowers:writing-plans`.
