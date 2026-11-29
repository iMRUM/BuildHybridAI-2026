# P81 — Guest hub skips phone-pairing servers (short design)

Approved by the owner 2026-11-29.

## Intent

A guest (demo) hub calls the `getIceServers` callable on mount and gets 403 "Guest accounts cannot pair a phone", a red console error a judge may open. Guests still cannot pair a phone (P14 scope); the hub simply must not ask.

## Goals / non-goals

- Goal: no `getIceServers` request and no 403 for a guest hub; owners unchanged (warm-up still happens).
- Non-goal: changing the callable or letting guests pair phones.
- Anti-goal: hiding the error (catching/silencing) instead of not making the call.

## Approaches

- **Chosen: decide in `OwnerHub`.** `web/src/ui/hub/HubScreen.tsx` passes `iceServers: canPair ? cloudIceServers : undefined` to `registerPhoneSources`; `canPair` joins the `useMemo` deps. Without `iceServers`, `registerPhoneSources` warms nothing, and any webrtc source falls back to `defaultIceServers` (public STUN, no callable). Reuses the existing `canPairPhone(household)` decision.
- Rejected: check `auth.currentUser.isAnonymous` inside `cloudIceServers` (puts a household decision in the transport layer).
- Rejected: catch the 403 quietly (the request still happens; Done-when asks for no request).

## Tests

`web/src/ui/hub/HubScreen.test.tsx`: mock `../../sources/webrtc/cloudIceServers`; render `HubScreen` (OwnerHub path) for an anonymous household and assert `cloudIceServers` is never called; for an owner household, assert it is called once.

## Verification

After landing on master and deploying hosting from master (owner approval for the deploy), run a fresh-profile "Try the demo" on the hosted site: console and network show no `getIceServers` and no 403. Any other guest-path console error found is recorded as new work in the item Log, not fixed on this branch.

## Process lines

- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P81` first.
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute docs/superpowers/specs/2026-11-29-p81-guest-hub-skips-ice-servers-design.md` in place of `superpowers:writing-plans`.
