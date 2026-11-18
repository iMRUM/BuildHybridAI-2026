# P09 — Hub dashboard

Status lives in the index (`../README.md`), not here.

## Why

The screen judges look at most. It must show the hybrid design working.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.5 (hub mode)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.3 (attribution counter)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §1 (judging criteria)

## Decided

- It shows source tiles, an event timeline, a hybrid counter ("frames that left the home" by reason), and a model status panel.

## Open question

What are the layout, information hierarchy, and live states of each tile?

## Done when

- Source tiles show a live preview, the last verdict, and an on-device/cloud badge.
- The event timeline shows events live from Firestore.
- The hybrid counter and model status panel are wired to real router data (after P08) or a typed interface ready for it.
- The layout works at laptop size and is checked in the browser.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

### 2026-11-18 — done

- **Spec:** `docs/superpowers/specs/2026-11-18-p09-hub-dashboard-design.md`. **Plan:** `docs/superpowers/plans/2026-11-18-p09-hub-dashboard.md` (executed inline, session `4908dabe-3a43-48bc-bdab-88fec7e0039c`).
- **Changed:** `/hub` is the real dashboard (`web/src/ui/hub/`):
  - hybrid strip: Nano status pill, counter, latencies, and a details panel with the last 10 decisions;
  - source tiles: live preview, last verdict, on-device / cloud badge, a state for every source status, and per-source Retry / Reconnect / Pick file / Remove;
  - live event timeline: the decision path per event, highlighting the newest open alert;
  - an add-source panel.
- **Router interface:** the hub talks to the router through a typed `HubRouter` (`routerPort.ts`), shaped after P08's `StatsSnapshot`. Until P08 merges, `disconnectedRouter` shows no counts and gives the real Nano status from a read-only `LanguageModel.availability()` probe. A dev-only `?fakeRouter=1` exists for layout work; it is labelled FAKE DATA and tree-shaken out of production.
- **Outside the touch area:** `watchEvents` gained an optional `onError` (P05 deferred minor). `App.test.tsx` stubs `HubScreen`.
- **Tests:** `npm --prefix web test` → 40 files, 308 tests pass. `npm --prefix web run build` → built, exit 0. `tsc --noEmit` clean.
- **Browser (Chrome, emulators, dev server :5178):**
  - The `fire-unattended.mp4` URL source previews live.
  - Events written into the emulator appear in the timeline within a second: pending ("on-device → checking in the cloud…"), then confirmed ("on-device → cloud confirmed"). The tile verdict, badge and critical border update with them.
  - A track `ended` gives "Video ended" + Reconnect, and Reconnect restores the live video without touching the second tile.
  - A URL source comes back by itself after a reload.
  - `?fakeRouter=1` shows counts, latencies and decisions.
  - The layout was checked at exactly 1366×768 (dark) and 1440×900 (light) in a same-origin iframe, because Chrome would not resize the window: no horizontal scroll, and the page fits the height.
  - Re-verified after the review fixes.
- **Found in the browser and fixed:**
  - The router was stopped by StrictMode's cleanup, so the strip showed Nano "unavailable" while it was available. Fixed with `useOwnedRouter`.
  - "1 cloud confirmations": the counts are now singular for 1.
- **Final review** (fresh reviewer, opus): 0 Critical, 3 Important, all fixed test-first:
  - a pipeline that failed to start was silent;
  - the counter said "all with a reason" even when `framesUploadedWithoutCause > 0`;
  - fail-open events were badged "on-device" (now "cloud ?").
  - Nine minors were deferred; they are listed in the knowledge log.
- **Not verified:** a webcam source (needs the owner to allow camera access) and the hidden-tab banner in a real hidden tab.

### 2026-11-18 — webcam check (after merge)

- On master, `/hub` with the owner's camera permission: the Integrated Camera + default mic source "Laptop cam" shows a live preview (640×480, video and audio tracks live).
- A simulated unplug (`ended` on the video track) shows "Camera disconnected" + Reconnect. Reconnect restores the live preview, and the other tile is unaffected.
