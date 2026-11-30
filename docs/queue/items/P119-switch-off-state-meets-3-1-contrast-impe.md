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
