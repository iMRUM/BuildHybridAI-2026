# P38: judge-path checklist and fresh-profile check (design)

Status: approved by the owner, 2026-11-29.

## Intent

A judge opens `hearthguard-2026.web.app` with only Chrome and a few minutes. In the first minute they must understand what they see and get every picked rule to fire, with Nano and without. Without Nano nothing happens until "Check cameras in the cloud…" is clicked, and alerts then arrive over ~1-5 minutes, so the guidance has to cover that wait, not one screen.

## Goals, non-goals, anti-goals

- Goal: a skippable "What to watch" checklist in the demo household only, that leads with the consent step and ticks itself as each picked camera's rule fires.
- Goal: a clean guest console (no `getIceServers` 403 for guests).
- Goal: a logged hosted fresh-profile check, with and without Nano, with screenshots.
- Non-goals: a tour for signed-in households; a tour library; new backend or Firestore fields.
- Anti-goals: anything that blocks the page (overlays, modals) while the judge waits; a checklist row that can never tick for a camera the judge picked.

## Approaches

- **Live checklist card (picked by the owner).** One card that ticks from live events. No overlay; judges explore during the wait.
- Pop-up step tour: clearest first pass, but blocks the page and the alert step must wait for an alarm. Not picked.
- Intro sheet only: cheapest, but silent during the wait and does not ensure the consent click. Not picked.
- Build: client-only component (my call, approved): a tour library brings the rejected pop-up style and a dependency; Firestore state adds rules and writes for a household swept after 24 h.

## Design

`DemoChecklist` (in `web/src/demo/`), rendered by the hub only when the household is a demo (guest) one.

- **Placement:** top of the hub's left column (`hub-rules-col`), above the Rules card; on narrow screens it stacks first.
- **Row 1, the checks:** without Nano and before cloud-vision consent: "Start the cloud checks" holding the hub's existing consent control (`CloudVisionConsent`). With Nano available: "Checks run on this laptop (Gemini Nano)", ticked. After consent: ticked.
- **One row per picked demo camera** (from the demo selection in the hub's sources), "<title> · <room>". It ticks on that source's first event. Clicking the row scrolls to that camera card and briefly highlights it.
- **Calm camera** (`calm: true`, "Calm waves"): reads "should stay quiet"; it does not wait for an alert and does not block completion.
- **Last row:** "See what stayed on this laptop" opens the ⓘ hybrid numbers on the Events card; ticks once opened.
- **Done:** when every row is ticked the card says "All rules fired" and collapses to that line; "Show steps" reopens the rows (P102).
- **Skip / state:** "Skip" hides it. Skip and done are kept in `localStorage` keyed by the guest uid, so "Restart the demo" (new uid) shows it again.
- **Look and copy:** go through Impeccable (craft for the card, clarify for the copy), in the hub's Lamplight look.

## Console

- Guests skip the `getIceServers` call (they cannot pair a phone).
- Other console errors found in the check are fixed in this branch if small, otherwise queued.

## The check (Done when)

After the branch lands on master and hosting is deployed from master (deploy asked of the owner first), on `hearthguard-2026.web.app`:

1. Fresh profile without Nano (Playwright Chromium): Try the demo → default picks plus the waves pair → Start → checklist → every rule fires; console checked.
2. Fresh profile with Nano (a new Chrome profile; the owner may need to open one): the same.

The checklist, timings, screenshots (`docs/evidence/p38/`) and console results go in P38's Log; bugs found are fixed or queued.

## Left to the builder

- Exact event-to-row matching (by `sourceId`), the highlight style and duration, how the ⓘ panel is opened from the checklist (a callback or a shared state), and test structure.

## Chain instructions

- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P38` first.
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of `superpowers:writing-plans`.
- Hosting deploys only from master (parallel sessions overwrite branch deploys).
