# P97 — Hub header fits a phone (no sideways scroll)

Status lives in the index (`../README.md`), not here.

## Why

The P89 Impeccable critique (2026-11-29) found that on a 390px phone the hub's header widens to 541px. The cause is the "Sound is off" chip (`.status-sound`), which is `white-space: nowrap; flex: none`. So the hub page scrolls sideways on phones, including for a judge who opens the hub on a phone. The owner chose to queue it rather than fix it inside P89, whose files did not include the hub.

## Sources

- `web/src/ui/hub/hub.css:25-45` (`.hub-statusbar`, `.status-sound`), `web/src/ui/hub/SoundBanners.tsx` (`SoundIndicator`)
- `web/src/styles.css` header rules and the `@media (max-width: 480px)` block
- The P89 critique findings: `docs/superpowers/specs/2026-11-29-p89-logo-home-design.md`, "Impeccable findings", finding 4
- The Impeccable design skill (`impeccable:impeccable`, `adapt`)

## Decided

- Fix it with Impeccable's `adapt` command (owner, 2026-11-29).

## Open question

On a phone, should the sound chip shrink with an ellipsis, wrap under the status line, or shorten its copy?

## Done when

- At 390x844 the hub (guest demo, sound off) has no horizontal scroll, and the sound chip is still readable with "Turn sound on" reachable.
- The `web/` tests pass.
- It has been checked on the hosted app at 390x844 and 1280x800.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-29: added via /superbrainstorming extend, from the P89 Impeccable critique (finding 4).
- 2026-11-30: done (pending landing and the live check). Spec `docs/superpowers/specs/2026-11-30-p97-hub-header-phone-design.md`, plan `docs/superpowers/plans/2026-11-30-p97-hub-header-phone.md`.
  - Cause: at 390px the status bar sat in a 107px column beside the model pill; the no-wrap "Sound is off" chip (286px) widened the page to 541px.
  - Change (`web/src/ui/hub/hub.css`, `@media (max-width: 480px)` only): the status line takes its own row; the chip may wrap; "Turn sound on" gets a 44px tap target (Impeccable `adapt`) without the chip growing; the compact path of light wraps so "How it decided" drops under long laptop-mode counts (final review, measured 391px before).
  - Verified on the hosted guest hub with the branch CSS injected: 390x844 page width 375 (viewport minus scrollbar), chip on one line, button 44px inside the viewport; long alarm headline and sound-on cases fit; 1280x800 measures the same with and without the rule.
  - Tests: `web/src/ui/hub/hubPhone.test.ts` 3/3. `npm --prefix web test`: 182/183 files, 2548 passed, 1 failed: `router.test.ts` P79 "in cloud vision, each hallway frame is checked at once" timed out at 5 s under load average 190 from other sessions; the file passes 112/112 alone (three runs). Rerun at `ca2c7a0` with `npm --prefix web test -- --testTimeout=20000`: 183/183 files, 2549 passed, 1 expected fail. `tsc --noEmit` OK.
  - Final review (fresh, opus): one Important (path of light) fixed. Deferred minors: the tap area overlaps the headline by about 3px when the chip sits below it (not clickable); the test helper ignores comments and `screen and` media forms; the test uses `process.cwd()` (could move into `hubCss.test.ts`); `hubCss.test.ts`'s `rule()` now also sees the phone-block selectors.
  - Session: 60620a55-7586-4173-a366-1f1687661142.
