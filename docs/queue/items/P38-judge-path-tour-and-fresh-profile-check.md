# P38 — Judge-path tour and fresh-profile check

Status lives in the index (`../README.md`), not here.

## Why

A judge spends a few minutes on the hosted URL. If the first minute is confusing, or something breaks without Nano, Design and Stage One suffer.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §10.5 (judge path)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §2 item 5 (Try the demo)
- `docs/queue/items/P14-try-the-demo-household.md`

## Decided

- The tour runs only in the demo household and can be skipped.

## Open question

How many tour steps, and what does each point at (cameras, the hybrid counter, an alert, the rules drawer, the digest)?

## Done when

- On a fresh Chrome profile on `hearthguard-2026.web.app`, "Try the demo" plus the tour reaches every rule firing with no console errors, both with Nano and without it (logged with screenshots).
- The checklist and results are in this Log, and any bugs found are fixed or queued.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-21: added by `/superbrainstorming` after a review of the Devpost site (spec §10).
- 2026-11-29: Spec approved by owner: docs/superpowers/specs/2026-11-29-p38-judge-path-checklist-design.md
- 2026-11-29: done and landed (merge `8d037f7`, hosting deployed from master). Session `829defde-405d-4b54-90e9-909146d23a84` (not dispatched). Spec `docs/superpowers/specs/2026-11-29-p38-judge-path-checklist-design.md`, plan `docs/superpowers/plans/2026-11-29-p38-judge-path-checklist.md`.
  - **What changed:**
    - The tour is a live "What to watch" checklist (owner's pick over pop-up steps or an intro sheet). It sits at the top of the demo hub's left column, only in guest (demo) households, and has Skip.
    - Row 1 is the cloud checks. Without Nano it holds "Check cameras in the cloud…" through a new `HubRouter.Consent` slot. With Nano it reads "Checks run on this laptop (Gemini Nano)", ticked.
    - Then one row per picked demo camera. A row ticks on that camera's first **confirmed** event (pending and dismissed don't count) and stays ticked past the hub's newest-50 event window. Clicking a row scrolls to the camera and outlines it for 2 s (`data-source-id` on the tile).
    - Calm waves reads "Should stay quiet". A clipless camera reads "No clip yet". Neither blocks completion.
    - Last row: "See how it decided" opens the header's "How it decided" details. It works through window events (`OPEN_HYBRID_DETAILS`, `HYBRID_DETAILS_OPENED`) and is ignored while that panel shows nothing.
    - Done: "All rules fired" + Hide. Skip/done are kept per guest uid in `localStorage` (blocked storage falls back to memory).
    - Look and copy went through an Impeccable polish and clarify pass.
    - The guest `getIceServers` 403 was already fixed in P81. This check confirms there's no such call on the hosted guest path.
  - **Tests:**
    - `cd web && npm test`: 182 files, 2546 passed, plus 1 expected fail.
    - `npm run build`: ok.
  - **Checklist and results (hosted, `hearthguard-2026.web.app`, from master `8d037f7`):**
    - Path: fresh site data → Try the demo → default 4 home cameras + Baby crying + Dangerous waves + Calm waves → Start → checklist → (no Nano: consent from the checklist) → every row → "See how it decided" → "All rules fired".
    - **Without Nano** (Playwright Chromium, storage cleared): the card is top-left on arrival. After "Allow cloud checks" in the card, every alerting row ticked within about a minute and Calm waves stayed quiet. The details opened from the last row, then "All rules fired".
      - Console: 0 errors, no `getIceServers`, no reCAPTCHA CSP line.
      - Two warnings come from the environment: Chromium's "Unable to create a text session…" (no on-device model) and a check-in "speech failed: synthesis-failed" (no voices in Playwright).
      - Screenshots: `docs/evidence/p38/hosted-nonano-1-first-look.png`, `hosted-nonano-2-all-fired.png`.
    - **With Nano** (owner's Chrome, Browser 1, site data cleared; `LanguageModel.availability` = available): row 1 was ticked with no consent needed, and all 6 alerting rows ticked within about a minute of the hub opening. Calm waves stayed quiet, the details opened from the last row, then "All rules fired".
      - Console (Claude in Chrome, from mid-run): no errors. That view does not show Chrome's own LanguageModel warnings.
      - The details showed 3 of 18 on-device checks as "Check failed" with 7 cameras. Every rule still fired.
      - Screenshots: `docs/evidence/p38/hosted-nano-1-picker-setting-up.jpg`, `hosted-nano-2-all-fired-details.jpg`.
    - **Emulators** (before landing): the same path, all rows ticked, 0 console errors. Screenshots: `docs/evidence/p38/emu-*.png`.
  - **Bugs found:**
    - **The 300-frame daily cloud limit** (`cloud_daily_frames`): 7 cameras without Nano reach it in about 11 min, then camera checks stop until midnight. Owner decided to leave it at 300 (every rule fires well within it).
    - **At 390 px** the page scrolls sideways because of the header hybrid counter: P97 already covers this. The card fits.
  - **Final review:**
    - A fresh reviewer (opus) found 0 Critical and 3 Important. All three are fixed (dismissed/pending events ticked rows; rows un-ticked after the 50-event window; a blocked `localStorage` getter crashed the hub).
    - Two Minors were moved up to Important and fixed: the details row ticked "Seen" while the panel was hidden, and row 1 said "No Gemini Nano" while Nano was downloadable. Each fix has a test that failed first.
    - Deferred minors:
      - Before the router is ready, row 1 has no button for a moment.
      - Repeat row clicks within 2 s cut the highlight short.
      - "All rules fired" is inserted already filled, so screen readers may not read it.
      - When done, the card keeps its rows and adds Hide instead of collapsing.
      - "No clip yet" is not reactive to the manifest load on its own.
  - **Rulings:**
    - The consent control comes via `HubRouter.Consent`, not a `Router` prop.
    - The status-bar consent button stays, so there are two buttons without Nano.
    - The details live in the header's "How it decided" panel, not on the Events card.
    - The spotlight has no transition (token rule).
    - The last row's copy is "See how it decided".
    - Baby crying was added to the check picks.
