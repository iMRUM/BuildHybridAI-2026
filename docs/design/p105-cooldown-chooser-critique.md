# P105 — Impeccable critique of the cooldown chooser

Date: 2026-11-30. Target: `web/src/ui/hub/rules/CooldownChooser.tsx`, `.cooldown-*` in `web/src/ui/hub/rules/rules.css`, at P105 `a88b698`, before polish.

**Method:** dual-agent. A reviewed the source and the live local demo (Vite + emulators) at 1440x900 and 390x844. B ran the detector on the source and injected it into the live page at both sizes.

Mode: Operate (rules drawer, new-rule form, Advanced fold). Screenshots: `docs/design/p105/before/`.

## Design health score: 28/40 (Acceptable)

| # | Heuristic | Score | Key issue |
|---|---|---|---|
| 1 | Visibility of system status | 2 | The disabled amount and unit look enabled; only the radio dot says which option applies. |
| 2 | Match system / real world | 3 | Durations in words are good, but the unit list always reads plural ("1 minutes") and the error says "seconds" while the unit is minutes. |
| 3 | User control and freedom | 2 | Switching Default, then Custom again, drops the typed value. |
| 4 | Consistency and standards | 2 | The Default label is styled as a field label (bold, small); Custom is body text. |
| 5 | Error prevention | 3 | Bounded, accepts 1.5 minutes. |
| 6 | Recognition rather than recall | 4 | The default is shown, in words, and follows Severity. |
| 7 | Flexibility and efficiency | 2 | Clicking the greyed amount box does not choose Custom. |
| 8 | Aesthetic and minimalist design | 3 | Quiet; the bold Default line reads like a heading. |
| 9 | Error recovery | 3 | Inline, plain, tied by `aria-describedby`; wording off for minutes/hours. |
| 10 | Help and documentation | 4 | The hint "How long before this rule can fire again" answers the question. |

## Detector (Assessment B)

- Source scan of `CooldownChooser.tsx` and `CustomEditor.tsx`: 0 findings.
- Live page, desktop and 390x844: 2 page-wide findings, none in the chooser. `low-contrast` (3 nodes, most likely the disabled Generate/Save buttons and dimmed Off rule rows, which WCAG exempts) and `cream-palette` (the intended warm palette). Both are out of scope.
- The detector did not see the disabled-state or tap-target problems; A did, and B's measurements confirm them (radios 13x13 px, no overflow at 390 px).

## Priority issues

1. **P1: Custom value lost on toggle.** Picking Custom always re-seeds from the default. Fix: remember the last custom amount and unit; seed from the default only the first time.
2. **P1: Disabled state invisible.** Inputs and selects have no `:disabled` style. Fix: mute the disabled amount and unit.
3. **P2: Unequal radio labels.** `.field > label` makes the Default label bold and small. Fix: both options in body text, the same weight.
4. **P2: Small tap targets; the greyed box is dead.** Fix: taller option rows (at least 36 px, the drawer's summary height), and focusing or clicking the amount or unit chooses Custom.
5. **P2: Copy.** Error names "seconds" whatever the unit; unit options always plural. Fix: "Enter a number, 0 or more, in whole seconds." becomes unit-aware ("Enter a number of minutes, 0 or more."), and the unit options follow the amount ("minute" for 1).

## Strengths

- The default is visible, in words, and follows Severity.
- Errors are polite, specific, and only under Custom.
- Wraps cleanly at 390 px.

## Applied

The owner chose to apply all five (2026-11-30). Checked live in the local demo (Vite + emulators) at 1440x900 and 390x844: `docs/design/p105/after/`.

1. The last custom duration is kept through a trip to Default and back (test "Default and back to Custom keeps the duration typed").
2. No fake disabled state: under Default the amount and unit stay enabled but muted (`--muted` on `--soft`, dashed border); pressing or typing in either chooses Custom; tabbing through leaves Default alone (final review I2; tests "pressing on the amount box…" and "tabbing through…").
3. Both options are body text at the same weight.
4. Option rows are 36-40 px tall, radios 1.1rem in `--accent-line` (3:1 in light, P43 token test); the custom row wraps at 390 px with no overflow (scrollWidth 375).
5. Errors name the unit ("Enter a number of minutes, 0 or more."; "Use whole seconds." for a fraction of a second); unit options read "minute" for 1.
