# P102 — P38 review minors

Status lives in the index (`../README.md`), not here.

## Why

P38's final whole-branch review left five minor findings in the demo hub's "What to watch" checklist, deferred to land before the deadline. Each is small, but a judge can hit them.

## Sources

- `docs/superpowers/specs/2026-11-29-p38-judge-path-checklist-design.md`
- `docs/queue/items/P38-judge-path-tour-and-fresh-profile-check.md` (Log, "Final review")
- `web/src/demo/DemoChecklist.tsx`, `web/src/demo/checklist.ts`, `web/src/demo/demo.css`

## Decided

Owner approved adding it (2026-11-29). Fix the five:

1. Before the hub's router is ready, row 1 says "Start the cloud checks" with no button (`HubRouter.Consent` renders null).
2. Clicking rows again within 2 s cuts the camera highlight short: the earlier `setTimeout` removes the outline (no timer is cleared).
3. "All rules fired" is a `role="status"` paragraph inserted with its text, so screen readers may not announce it; keep the live region mounted and change its text.
4. When done, the card keeps every row and adds Hide; the spec said it collapses.
5. "No clip yet" depends on the hub re-rendering after the clip manifest loads; it is not reactive on its own.

## Open question

For item 4: collapse to the one "All rules fired" line with a way to reopen the rows, or keep the rows (they double as a summary) and update the spec?

## Done when

- Each of the five has a test that failed first and now passes (or, for 4, the owner's choice is built and the spec updated).

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-29: added from P38's close-out, owner approved.
- 2026-11-30: done. Spec `docs/superpowers/specs/2026-11-30-p102-p38-review-minors-design.md`, plan `docs/superpowers/plans/2026-11-30-p102-p38-review-minors.md`. Session `43139db8-50f7-4e8c-b025-8c1547e25e91` (not dispatched).
  - **Open question (item 4):** the owner left it to Impeccable, which chose to collapse with a way back. When done, the card shows "All rules fired" plus a "Show steps" / "Hide steps" toggle, and "Hide" stays in the header. The P38 spec's Done bullet now says so.
  - **What changed** (`web/src/demo/DemoChecklist.tsx`, `clips.ts`, `demo.css`, and one prop in `web/src/ui/hub/HubScreen.tsx`):
    1. Before the router is ready (`consentReady={snap.connected}`), row 1 shows a disabled "Getting ready…" button.
    2. Each camera has its own spotlight timer, so a repeat click restarts the full 2 s.
    3. The `role="status"` line is mounted from the first render and its text changes, so screen readers announce it.
    4. The collapse with "Show steps", as above.
    5. `clips.ts` has `subscribeManifest`/`manifestVersion`, notified in `finally` so a failed load notifies too. The card subscribes, so "No clip yet" updates without the hub redrawing.
  - **Tests (each failed first):**
    - "row 1 shows a disabled Getting ready…"
    - "a repeat click restarts the full highlight"; "highlights on two cameras keep their own timers" passed before the fix and stays as a guard.
    - "the status region is there before completion…"
    - "done collapses to one line, Show steps reopens the rows"
    - "a card that is no longer complete shows its rows again"
    - clips "tells subscribers once the manifest load settles, even on failure"
    - "No clip yet turns to Waiting… when the manifest lists a clip"
  - **Results:** `cd web && npx tsc --noEmit -p .` clean, and `cd web && npm test` gives 183 files, 2610 passed, 1 expected fail.
  - **Look:** checked with Impeccable's craft floor and a screenshot of the card's markup on a static page with the real `styles.css` and `demo.css`. This worktree has no `.env.local`, so it was not checked in the live hub. The "Show steps" text was moved left 4 px to line up with "All rules fired".
  - **Final review:** a fresh reviewer (opus) found 0 Critical, 2 Important and 5 Minor. Both Important are fixed:
    - Completing the card dropped keyboard focus. Focus now moves to "Show steps"; test "completing the card from a row keeps keyboard focus on Show steps" went RED→GREEN.
    - The collapse reset had no test. Test "re-completing after the card reopened starts collapsed again" was proven by deleting the reset line (RED), then restored.
  - **Rulings:**
    - The placeholder is a plain disabled button, because `CloudVisionConsent`'s buttons carry no class.
    - The look was checked on a static page rather than with `/impeccable polish` in the live hub.
  - **Deferred minors:**
    - Row 1 says "Getting ready…" forever on a locked (second tab) or failed hub.
    - `consentReady` doesn't check that the router has a Consent control; only the dev fake router lacks one.
    - No HubScreen-level test that `consentReady` is false while the router starts.
    - `aria-controls` names an unmounted list while the card is collapsed.
    - The negative margins in `demo.css` assume the `--s2` gap and `button.link`'s `var(--s1)` padding.
