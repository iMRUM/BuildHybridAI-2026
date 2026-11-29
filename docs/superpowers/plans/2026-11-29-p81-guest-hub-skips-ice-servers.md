# P81 Guest hub skips phone-pairing servers Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A guest (anonymous) hub never calls the `getIceServers` callable; an owner hub still warms it once.

**Architecture:** `OwnerHub` in `web/src/ui/hub/HubScreen.tsx` passes `cloudIceServers` to `registerPhoneSources` only when `canPair` is true. Without it, nothing is warmed and webrtc sources fall back to `defaultIceServers` (public STUN, no callable).

**Tech Stack:** React, Vitest, Testing Library.

**Spec:** `docs/superpowers/specs/2026-11-29-p81-guest-hub-skips-ice-servers-design.md`

## Global Constraints

- Guests still cannot pair a phone (P14 scope); `getIceServers` itself is unchanged.
- Do not silence or catch the 403: the request must not happen.
- No new worktree; `/pick done P81` before finishing; questions via `AskUserQuestion`.

## Review Focus

- Owner hub after the change: still warms `cloudIceServers` exactly once (pinned by the owner test).
- `canPair` flipping for the same uid (guest restart gives a new uid, so this is rare): the memo must rebuild with the right ICE source; `canPair` is in the `useMemo` deps.
- Member path (household id ≠ uid): no `OwnerHub`, so no call; already covered by the existing member test.

---

### Task 1: Guest hub does not request ICE servers

**Files:**
- Modify: `web/src/ui/hub/HubScreen.tsx` (`OwnerHub`, the `useMemo` building the manager)
- Test: `web/src/ui/hub/HubScreen.test.tsx`

**Interfaces:**
- Consumes: `registerPhoneSources(manager, { db, uid, routerState, iceServers? })` from `./phoneSources`; `cloudIceServers: IceServersFn` from `../../sources/webrtc/cloudIceServers`.
- Produces: nothing new.

- [ ] **Step 1: Write the failing tests** in a new `describe("HubScreen ICE servers (P81)")`: mock `../../sources/webrtc/cloudIceServers` as `{ cloudIceServers: mocks.ice }` (`ice: vi.fn(async () => [])` added to the hoisted `mocks`), `mocks.pickRouter` returns `null`-ish so the owner hub stops at "Starting the hub…".
  - `"a guest hub never asks for phone-pairing servers"`: `mocks.household = { status: "ready", household: { id: "s", anonymous: true } }`; render `<MemoryRouter><HubScreen /></MemoryRouter>`; `expect(mocks.ice).not.toHaveBeenCalled()`.
  - `"an owner hub warms the phone-pairing servers once"`: same with `anonymous: false`; `expect(mocks.ice).toHaveBeenCalledTimes(1)`.
- [ ] **Step 2: Run** `cd web && npx vitest run src/ui/hub/HubScreen.test.tsx` — expected: guest test FAILS (called once), owner test passes.
- [ ] **Step 3: Implement** in `OwnerHub`: `iceServers: canPair ? cloudIceServers : undefined`, `useMemo` deps `[uid, canPair]`, with a one-line P81 comment.
- [ ] **Step 4: Run** the file again, then the full web suite `cd web && npx vitest run` and `npx tsc -b` (or the project's typecheck script) — expected: all pass.
- [ ] **Step 5: Commit** `fix(P81): a guest hub never requests phone-pairing servers`.

### Task 2: Hosted check (after landing on master)

- [ ] Deploy hosting from master (owner approval), then a fresh-profile "Try the demo" on the hosted URL: no `getIceServers` request, no 403 in the console. Record other guest-path console errors as new work in the item Log.
