# P89: Logo goes to this device's home screen (short design)

Approved by the owner 2026-11-29. Item: `docs/queue/items/P89-logo-goes-to-this-device-s-home-screen.md`.

## Intent

The Hearthguard logo in the header always links to `/`, the "What is this device?" picker. The owner wants it to take each device back to its own home: the hub on the laptop, the camera screen on a camera phone, the alerts list on an alert phone.

## Goals / non-goals

- Goal: logo -> `/hub`, `/node`, `/alerts` by device role; `/` when the device has no role.
- Goal: an Impeccable pass on the header navigation, each finding applied or turned down with a reason.
- Non-goal: redesigning the header or the picker. Anti-goal: losing the way back to the picker.

## Constraints

- UI in English. Touch only `web/src/ui/shell` and `web/src/modes.ts` (the item's `touches`).
- Deadline: submission 2026-11-29, hard deadline 2026-11-30 14:00 PT. Only small Impeccable findings get applied.

## Approaches

1. **Chosen:** role from the current path first, then the saved last mode, then `/`; the header (`Layout`) saves the mode whenever a role screen loads. One place, in scope.
2. Saved mode only (no path check): wrong when a device visits another role's screen before saving; turned down.
3. Make each screen (`HubScreen`, `AlertsScreen`) call `setLastMode` itself: touches `ui/hub` and `ui/alerts`, outside this item; turned down.

## Design

- `modes.ts`: `modeForPath(pathname): Mode | null`. `/hub` -> hub, `/node` -> node, `/alerts` and `/alerts/...` -> alerts, anything else -> null. Add `homePath(pathname, storage?)`: path of `modeForPath ?? getLastMode`, else `/`.
- `Layout.tsx`: the `.brand` link's `to` is `homePath(pathname)`. An effect saves `modeForPath(pathname)` with `setLastMode` when it is not null, so direct visits (bookmarks, push-alert links) count.
- The picker and role-less screens (`/`, `/household`, `/join/...`, `/demo/cameras`, `/debug/...`): logo goes to the saved mode, or `/` with none. "Switch mode" in the menu stays the way to the picker.
- Tests: `modeForPath`/`homePath` unit tests; App-level tests for logo href on a hub device, a camera, an alert phone, no saved mode, alert details, and the picker; and that visiting `/alerts` saves the mode.

## Impeccable pass

Run `impeccable:impeccable` (critique/clarify) on the header navigation: logo, menu, reaching the picker. Record each finding here as applied or turned down with a reason. Findings: see "Impeccable findings" below, filled in during implementation.

## Impeccable findings

(filled in during implementation)

## Left to the builder

Exact test file placement, effect details, accessible name of the logo link if Impeccable suggests one.

## Chain instructions

- When reaching superpowers:finishing-a-development-branch, run `/pick done P89` first.
- You are already in this item's isolated worktree. Do not create another worktree (skip superpowers:using-git-worktrees).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute docs/superpowers/specs/2026-11-29-p89-logo-home-design.md` in place of `superpowers:writing-plans`.
