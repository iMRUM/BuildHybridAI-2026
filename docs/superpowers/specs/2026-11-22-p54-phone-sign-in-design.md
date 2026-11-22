# P54 — Phone sign-in when Chrome holds another Google account

Date: 2026-11-22. Queue item: `docs/queue/items/P54-phone-sign-in-when-chrome-holds-another.md`.

## Intent

A phone whose Chrome is signed in to someone else's Google account cannot sign in to
Hearthguard with Google, so it cannot become a camera node (guests cannot pair). Family phones
are often like this. The owner should be able to turn such a phone into a node from a normal
Chrome tab.

## What the spike showed (2026-11-22, Galaxy A7, Android 8, Chrome 101)

- `signInWithPopup` (today): popup blank, Chrome opens its own account screen (P34 finding).
- `signInWithRedirect` on `hearthguard-2026.firebaseapp.com` (same-site `authDomain`, so not a
  storage-partitioning problem): Chrome again shows its own account screen, listing only the
  device's accounts; Back leaves a blank page. **Redirect does not help.** Any fix must avoid
  `accounts.google.com` on that phone.

## Approaches

| | Approach | Trade-off |
|---|---|---|
| **A (picked)** | **Sign-in QR from the hub**: the hub's pairing QR also carries a one-time code; a Cloud Function swaps it for a custom token; the phone signs in with it. Plus hint B as a fallback. | Works in a normal tab on any phone, one scan. Costs two callables and one IAM grant. |
| B | Hint only: after the Google popup fails, say "open this in an Incognito tab" with a copy button. | Cheapest; still needs Incognito. Kept as A's fallback. |
| C | Email sign-in link. | The email lands on the owner's own phone, not the borrowed one. Rejected. |

Owner picked A + hint, 2026-11-22.

## Design

### Functions (`functions/src/signInCodes.ts`, exported in `index.ts`)

- `createSignInCode` (onCall, `enforceAppCheck: true`): caller must be signed in and not
  anonymous. Makes a random code (32 bytes, base64url), stores
  `signInCodes/{sha256(code)}` = `{ uid, expiresAt: now + 10 min, used: false, createdAt }`,
  returns `{ code, expiresAt }`. The raw code is never stored. At most a handful of open codes
  per uid (delete expired ones for that uid on create; builder's call on the exact cap).
- `redeemSignInCode` (onCall, `enforceAppCheck: true`, no auth needed): in a transaction,
  look up the hash; missing, used or expired → an `HttpsError` with a plain code
  (`code-invalid`, `code-used`, `code-expired`); otherwise mark used and return
  `{ token: await getAuth().createCustomToken(uid) }`.
- `signInCodes` stays unreadable to clients: the existing catch-all deny in `firestore.rules`
  covers it; add a rules test asserting that.
- IAM (hosted, done in the console via Chrome): the functions' service account needs
  `roles/iam.serviceAccountTokenCreator` on itself so `createCustomToken` can sign; the IAM
  Service Account Credentials API must be enabled. The auth emulator accepts unsigned custom
  tokens, so local work needs neither.

### Hub (`web/src/ui/hub`)

- While a pairing QR is shown (`AddSourcePanel` and `SourceTile` re-pair, both via
  `PairPhoneQr`), the hub mints a code and the QR/link becomes
  `…/node?hid=…&source=…#signin=<code>`. A fragment, so the code never reaches Hosting logs.
  Re-mint when it expires while the panel is open. If minting fails, show the plain link as
  today (pairing still works for a phone that can sign in).
- One muted line under the QR: "Scanning this signs the phone in to your account."

### Phone (`web/src/auth`)

- On app start, `AuthProvider` checks `location.hash` for `signin=<code>`. If present: stay
  `loading`, call `redeemSignInCode`, `signInWithCustomToken`, then remove the fragment with
  `history.replaceState`. This runs before `RequireAuth` can bounce to `/signin` (which would
  drop the fragment). Always redeem when a code is present (it replaces a guest or other
  session; the code is single-use anyway).
- On failure: clear the fragment, finish loading, and show the reason on the sign-in page
  ("This sign-in code has expired. Show the QR on your hub again." etc.).

### Fallback hint (B) — `SignIn.tsx` and `JoinScreen.tsx`

- When the Google popup ends with `auth/popup-closed-by-user` / `cancelled-popup-request`, or
  has not finished after 20 s, show: "Is this phone's Chrome signed in to another Google
  account? Scan the pairing QR on your hub to sign in, or open this page in an Incognito tab."
  with a Copy link button. Put the logic in one shared piece in `web/src/auth/`.

### Remove the spike

- Drop the `?redirect=1` switch and `spikeRedirectOutcome` (commit `d1b80b2`).

## Goals / non-goals / anti-goals

- Goal: the Galaxy, normal tab, Chrome on another account, scans the hub QR and becomes a node.
- Non-goal: a restricted "node-only" session. The phone gets the owner's full session, like
  signing in with Google would. *My call: the QR only appears when the owner opens pairing at
  the hub, the code is single-use and lives 10 minutes.*
- Non-goal: changing invites for family members' alerts phones (their Chrome holds their own
  account, so Google sign-in works).
- Anti-goal: a code that works twice, is readable by clients, or lands in a server log.

## Constraints

- English UI; no secrets in the repo; App Check on both callables; develop against emulators.
- Touches `web/src/auth`, `web/src/ui/hub`, `functions/`, `hosted:firebase` (index row gets
  `web/src/ui/hub` and `functions/` added).

## Done when

- On the Galaxy (normal tab, Chrome on another account) the owner scans the hub's pairing QR,
  is signed in without Google, and the phone goes live as a node on the hosted app.
- Tests: functions unit tests (create: anonymous refused, stores only the hash; redeem: valid,
  used, expired, missing), a rules test (`signInCodes` unreadable), web tests for the hash
  redeem in `AuthProvider` and the fallback hint. `cd web && npm test`, `npm run build`, the
  functions tests and `npm run test:rules` pass. Hosting and functions deployed.

## Process lines (for the plan)

- You are already in this item's isolated worktree. Do not create another worktree (skip
  `superpowers:using-git-worktrees`).
- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P54` first.
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in
  place of `superpowers:writing-plans`.

## Left to the builder

Exact open-code cap per uid; component split for minting; error copy wording beyond the lines
above; whether the 20 s timeout is a constant in the shared hint module.
