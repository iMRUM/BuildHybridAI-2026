# P119 — Switch off state meets 3:1 contrast (Impeccable)

Status lives in the index (`../README.md`), not here.

## Why

P111's Impeccable critique (2026-11-30) measured every app switch's off-state track (`--line` on `--card`) at about 1.3:1. WCAG 1.4.11 asks 3:1 for the parts of a control that show its state, so low-vision users can miss "off" on every switch: rules, Household email alerts, UI sounds.

## Sources

- `web/src/styles.css` (`input.switch`, around lines 189-200; tokens `--line`, `--card`, `--accent-line`, light and dark)
- Switch users: `web/src/ui/UiSoundsSwitch.tsx`, `web/src/ui/hub/rules/RuleRow.tsx`, `web/src/ui/hub/rules/CustomEditor.tsx`, `web/src/ui/household/HouseholdScreen.tsx`
- `docs/queue/items/P111-alerts-by-email-impeccable.md` (Log, 2026-11-30)

## Decided

- Fix it once in the shared `input.switch` style, not per screen.
- Keep the Lamplight look; go through `/impeccable polish`.

## Open question

Border on the off track, a darker track token, or an on/off cue beyond colour? Which keeps both themes coherent?

## Done when

- The `input.switch` off state is at least 3:1 against its background in light and dark, measured.
- The on state and focus ring still pass.
- Checked rendered on Household, the rules editor and the alerts screen.
- `cd web && npm test` passes.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-30: added from P111's closeout (owner approved).
- 2026-11-30: done (session 2e6555dd-e8e4-44a5-a655-7e03904ba488, not dispatched; `/pick --turbo`). Spec `docs/superpowers/specs/2026-11-30-p119-switch-off-contrast-design.md`, plan `docs/superpowers/plans/2026-11-30-p119-switch-off-contrast.md`.
  - What changed: shared `input.switch` (`web/src/styles.css`) draws off as an outlined track: `--line` fill, 2px inset `--muted` ring, `--muted` knob. On is unchanged (filled `--accent-line`, white knob, no ring). A `forced-colors` block draws it in system colours (it vanished there before). Six pairs added to `docs/design/contrast-pairs.json`; pin test `web/src/ui/shell/switch.test.ts`.
  - Measured: ring 6.50:1 on `--card` light / 7.11:1 dark (5.77 / 7.66 on `--bg`); knob 4.42 / 5.57 on the track (was 1.47 / 1.27). On track 4.84 / 8.19 on card; focus outline unchanged (`--accent-line`, offset 2px, clear of the inset ring).
  - Rendered in Chrome (Playwright, emulators, demo + emulator Google sign-in), light and dark: Household "Email me alerts", rule editor switches (CustomEditor), UI sounds on /alerts; computed styles equal the tokens; forced-colors emulation shows both states.
  - Tests: `cd web && npm test` 186 files, 2738 passed + 1 expected fail; `npx tsc --noEmit` clean.
  - Rulings: knob colour snaps (P43 allows transitions on opacity and transform only); forced-colors fallback added; an off built-in rule is removed from the list (P105), so the off check used CustomEditor's switch.
  - Final review (fresh reviewer, opus): ready to merge, 0 Critical/Important. Deferred minors: faded off rule row (`.rule-row.off` opacity 0.7) not in the pairs (ring 3.35:1 light, knob 2.57:1); forced-colors focus outline stays amber (add `outline-color: Highlight`); disabled switch in forced colors could use `GrayText`. Known, out of scope: dark on-state white knob 2.05:1 (amber track 8.19:1 carries the state); disabled Household switch with no address about 2.43:1 (WCAG exempts disabled).
