# P21 — Sign-in return and shell polish (design)

Approved by the owner 2026-11-18. Small change; short design.

## Instructions for the chain

- You are already in this item's isolated worktree (`.worktrees/P21`). Do not create another worktree (skip `superpowers:using-git-worktrees`).
- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P21` first, which closes the item and then finishes the branch.
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of `superpowers:writing-plans`.

## Intent

A signed-out visitor who opens a deep link (P11's camera-node QR link with pairing data in the query, or a P10 notification's `/alerts/<hid>/<eventId>`) must land on that link after sign-in, not on the mode picker. The shell must also handle a failed sign-out, show household errors in plain words with Retry, and have tests for the untested sign-in paths. Judges see this shell first.

## Goals

- Return-to keeps path and query, for Google and guest sign-in.
- Only same-app paths are honoured; anything else falls back to `/`.
- Failed sign-out shows a message; the user stays signed in.
- Household errors are classified into plain text with a Retry button that re-runs `ensureHousehold` in place.
- Component tests: popup-blocked, guest sign-in, storage-blocked mode picker, return-to (`/node?x=1` and `/alerts/h1/e1`), rejected return targets, sign-out failure, Retry.

## Non-goals / anti-goals

- No redirect-based sign-in flow; the Google popup stays.
- No open redirect: an external URL in `next` must never be followed.
- No new styling beyond existing classes (P15 owns design polish).

## Approaches

- **Query parameter `?next=` (chosen).** Survives a reload of `/signin` and an Android Chrome tab discard while the popup is open; visible and testable.
- Router location state: works for the common popup case (page stays alive) but is lost on reload or tab discard. Rejected for that reason.

## Design

- `web/src/auth/returnTo.ts`: `safeReturnTo(next: string | null): string`. Accepts only values that start with a single `/` (not `//`), contain no `\`, no scheme, and are not malformed (decode failure); otherwise `/`. Also rejects `/signin` itself (loop) → `/`.
- `RequireAuth`: redirects to `/signin?next=<encodeURIComponent(pathname + search)>`; omits `next` when the target is `/`.
- `SignIn`: when signed in, `<Navigate to={safeReturnTo(searchParams.get("next"))} replace />`. Tests also cover popup-blocked and guest.
- `Layout`: sign-out wrapped in try/catch; on failure shows `role="alert"` text "Couldn't sign out. Check your connection and try again."; cleared on next attempt.
- `useHousehold`: returns state plus `retry()`; a retry counter in the effect deps re-runs `ensureHousehold`, showing loading meanwhile. Error state carries a `kind`: `denied` | `offline` | `other`.
  - `denied` (codes `permission-denied`, `unauthenticated`, or code/message mentioning App Check / `appCheck/`): "This device couldn't be verified. Reload the page, or try another browser."
  - `offline` (`unavailable`, `auth/network-request-failed`, or `navigator.onLine === false`): "You're offline. Hearthguard will set up your household when you reconnect."
  - `other`: "Couldn't set up your household. Please try again."
  - The header shows the text plus a Retry button.
- Mode picker storage-blocked behaviour already exists in `modes.ts`; only a component test is added (localStorage throwing → picker renders, clicking still navigates).

## Left to the builder

- Exact classifier placement (`household/errors.ts` suggested) and unit tests for it.
- Keeping existing `App.test.tsx` cases green while adapting the household-error test to the new text.

## Verification

`npm --prefix web test` passes; tests above exist and fail before the change.
