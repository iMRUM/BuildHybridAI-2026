# P119: Switch off state meets 3:1 contrast (design)

Item: `docs/queue/items/P119-switch-off-state-meets-3-1-contrast-impe.md`. Size: a small change.

## Intent

WCAG 1.4.11 asks 3:1 for the parts of a control that show its state. Every app switch's off track
(`--line` on `--card`) measures 1.47:1 light and 1.27:1 dark, so low-vision users can miss "off" on rules,
Household email alerts and UI sounds. Fix it once, in the shared `input.switch` style
(`web/src/styles.css`), keeping the Lamplight look, through `/impeccable polish`.

Non-goals: changing token values (`--line` is used for every border in the app), per-screen overrides,
new switch markup. Anti-goal: a switch that reads louder than the content it controls.

## Approaches

- **A. Outlined off track (chosen by the owner).** Off: pale `--line` fill, a 2px inset ring in `--muted`, a
  `--muted` knob. On: unchanged, filled `--accent-line` with a white knob. Off is "outlined" and on is "filled",
  a cue beyond colour (Material 3's pattern). Measured: ring vs `--card` 6.50:1 light, 7.11:1 dark; ring vs
  `--bg` 5.77 / 7.66; `--muted` knob vs `--line` track 4.42 / 5.57.
- B. Darker off track (`--muted` fill). Rejected: in dark the white knob is 2.36:1 on it, and both states become
  heavy fills told apart mostly by hue.
- C. A plus I/O glyphs in the track. Rejected: busy on a 2.5rem switch, off Lamplight.

## Design

- `input.switch` (off): keep `background: var(--line)`; add `box-shadow: inset 0 0 0 2px var(--muted)`
  (inset, so the 2.5rem x 1.4rem size and layout do not change). `::after` knob `background: var(--muted)`.
- `input.switch:checked`: `background: var(--accent-line)`, `box-shadow: none`, knob `#fff` (as today).
- Transition the knob's colour with its existing `transform` transition (`--dur-fast`, `--ease-out`);
  reduced motion is already handled by the tokens if they zero durations, else leave as is.
- Focus ring (`outline: 2px solid var(--accent-line)`, offset 2px) unchanged; re-measure it still passes.
- Disabled keeps `opacity: 0.55` (WCAG exempts disabled controls).
- Update the comment above the rule with the measured ratios.

Builder's calls: exact knob inset if the ring crowds the 1rem knob (e.g. keep `top/left: 0.2rem`), and a
`@media (forced-colors: active)` fallback if the switch disappears in forced colours.

## Known, not changed here

Dark on state: white knob on `--accent-line` (#f2a54a) is 2.05:1. The state still passes because the amber
track is 8.19:1 against `--card`. Record it in the item Log; not in scope.

## Done when (from the item)

- Off state at least 3:1 against its background, light and dark, measured (computed styles in the browser,
  both themes).
- On state and focus ring still pass.
- Checked rendered on Household (email alerts), the rules editor (RuleRow, CustomEditor), and the UI sounds
  switch, both themes, with screenshots.
- `cd web && npm test` passes.

## Process

- When reaching superpowers:finishing-a-development-branch, run `/pick done P119` first.
- You are already in this item's isolated worktree. Do not create another worktree (skip
  superpowers:using-git-worktrees).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of
  `superpowers:writing-plans`.
- UI work goes through `/impeccable polish` (owner's standing rule).
