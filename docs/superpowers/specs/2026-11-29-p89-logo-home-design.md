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
- `Layout.tsx`: the `.brand` link's `to` is `homePath(pathname)`. An effect saves the role of an exact role screen when the device has none yet, so a fresh device's direct visit (bookmark) counts. (Amended after the Impeccable pass and the final review: alert details and later visits do not change a saved role.)
- The picker and role-less screens (`/`, `/household`, `/join/...`, `/demo/cameras`, `/debug/...`): logo goes to the saved mode, or `/` with none. "Switch mode" in the menu stays the way to the picker.
- Tests: `modeForPath`/`homePath` unit tests; App-level tests for logo href on a hub device, a camera, an alert phone, no saved mode, alert details, and the picker; and that visiting `/alerts` saves the mode.

## Impeccable pass

Run `impeccable:impeccable` (critique/clarify) on the header navigation: logo, menu, reaching the picker. Record each finding here as applied or turned down with a reason. Findings: see "Impeccable findings" below, filled in during implementation.

## Impeccable findings

Critique run 2026-11-29, two independent reviewers (design review of the source plus the hosted demo at 1280x800 and 390x844, and the detector). Score 21/36 (Acceptable); snapshot `.impeccable/critique/2026-11-29T15-32-27Z__web-src-ui-shell-layout-tsx.md` (local, not committed). The detector found nothing in the header code; its 3 borderline low-contrast advisories are on sign-in body copy, outside this item. The owner said to go with the recommendation: apply 1, 2, 3 and 5; send 4 to the queue.

1. **[P1] The device's role is not shown in the header or menu.** **Applied:** a "This device" group names the role (label and blurb from `MODES`), or says "Not chosen yet".
2. **[P1] "Switch mode" was unguarded on the hub, first-focused and next to Sign out.** **Applied:**
   - It is now "Change what this device is", in the "This device" group, apart from Sign out.
   - On the hub it is described by "Stops watching on this laptop".
   - A menu opened by a tap or click now focuses the list, not the first item. Items are out of the Tab order (the standard menu pattern), so a stray Enter or tap runs nothing. Keyboard opening still focuses the first item.
3. **[P2] A push link opened on the hub laptop re-saved its role as alerts.** **Applied:** a role screen saves the role only on the exact `/hub`, `/node` and `/alerts` screens (`roleScreenMode`), and only when the device has no role yet. The final review showed that otherwise the next click ("All alerts", or the logo) re-saved alerts. Changing role stays the picker's job (plus the camera screen and the demo, which save their own). The "This device" row shows the saved role first. Alert details still send the logo to `/alerts`. Path matching ignores case, as the router does.
4. **[P2] The hub header scrolls sideways at 390px** (the `.status-sound` chip, `web/src/ui/hub/hub.css`). **Turned down here:** it is in `ui/hub`, outside this item, and changes the hub screen. Sent to the queue as new work.
5. **[P3] Labels and screen readers.** **Applied:** "Personal" became "Account", the who row reads "Signed in as …", and menu sections are `role="group"` named by their heading (`MenuGroup`).

Minor observations, turned down for the deadline: the household Retry button is 36px on desktop (fine on phones); the picker's painting is cropped under the header at 1280x800 (picker art, not navigation); no visible "Back to Hub" label on the picker (the logo and the This device group now cover it).

## Left to the builder

Exact test file placement, effect details, accessible name of the logo link if Impeccable suggests one.

## Chain instructions

- When reaching superpowers:finishing-a-development-branch, run `/pick done P89` first.
- You are already in this item's isolated worktree. Do not create another worktree (skip superpowers:using-git-worktrees).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute docs/superpowers/specs/2026-11-29-p89-logo-home-design.md` in place of `superpowers:writing-plans`.
