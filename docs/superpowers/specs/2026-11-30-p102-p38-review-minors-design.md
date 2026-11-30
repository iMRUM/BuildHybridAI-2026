# P102: P38 review minors (design)

Status: waiting for owner approval, 2026-11-30.

## Intent

The demo hub's "What to watch" card (P38) is the judge's path through the demo. P38's final review left five small faults a judge can hit. Fix them, each with a test that fails first. Short design: a small change in `web/src/demo/`.

## Goals, non-goals, anti-goals

- Goal: the five faults below fixed, each with a test that failed first.
- Non-goals: new rows, new copy beyond what is named here, changes outside the demo card and `clips.ts`.
- Anti-goals: anything that blocks the page or moves the Rules card around while the judge waits.

## Approaches

Each fix has one sensible way except item 4, where the owner left the choice to Impeccable:

- (a) **Collapse to one line, reopenable (picked by Impeccable, owner delegated).** The card has done its job, and keeping every row pushes the Rules card down. The rows stay one click away.
- (b) Keep the ticked rows as a summary and change the spec: costs space in the left column for the rest of the visit.
- (c) Collapse with no way to reopen: hides a calm camera that alerted. Rejected.

## Design

1. **Row 1 before the router is ready.** When `consent` renders nothing yet, row 1 shows a disabled button, "Getting ready…", in the action slot. The real control replaces it once ready. How "renders nothing" is detected is left to the builder; a `consentReady` prop from the hub (router ready) is the expected route.
2. **Spotlight timer.** Keep one timer per camera tile. A repeat click clears the old timer and restarts the full `SPOTLIGHT_MS`.
3. **Announced completion.** The `role="status"` element is mounted from the first render (empty until done). When every row is ticked, its text becomes "All rules fired". The intro paragraph sits outside the live region.
4. **Collapse when done.** When complete, the card shows the status line "All rules fired" and a text button "Show steps" (`aria-expanded`, controls the rows list). Open, it reads "Hide steps" and the rows show. "Hide" in the header stays as it is (it stores `done`). The P38 spec's "collapses" now means this.
5. **Reactive "No clip yet".** `clips.ts` exposes a subscribe/version pair that fires once the manifest load settles. The card subscribes (`useSyncExternalStore`) so its rows recompute without the hub drawing again.

Copy and the collapsed look go through Impeccable (clarify, polish) in the hub's Lamplight look.

## Left to the builder

- How the hub passes readiness, the test structure, and the toggle's exact styling (a `link` button, like Skip/Hide).

## Chain instructions

- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P102` first.
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute docs/superpowers/specs/2026-11-30-p102-p38-review-minors-design.md` in place of `superpowers:writing-plans`.
- Hosting deploys only from master (parallel sessions overwrite branch deploys).
- UI items, copy included, go through the fitting Impeccable command.
