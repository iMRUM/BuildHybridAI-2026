# P40: Visual system v2 and first screen (design)

Item: `docs/queue/items/P40-visual-system-v2-and-first-screen.md`. Direction: `docs/design/brief.md`
(Lamplight, "Reading lamp", owner-approved 2026-11-21). This doc records only what P40 decides on top
of the brief; where they differ, the brief wins except where noted here.

- When finishing, run `/pick done P40` first, which closes the item and then finishes the branch.
- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of `superpowers:writing-plans`.

## Intent

Every screen draws on `web/src/styles.css`. Landing the Lamplight tokens, type, mark and motion there
first lets P41 (hub) and P42 (phones) restyle their screens without touching shared CSS, and gives
the first screens a judge sees (sign-in, mode picker, header) the new look.

Goals: brief §2 tokens with theme scoping; §3 fonts self-hosted; §4 mark, icons, favicon; §5 motion
primitives; header, sign-in and mode picker restyled. Non-goals: hub layout, path of light, tiles,
phone alert screen (P41/P42); the demo household (P14). Anti-goals: anything that makes the hub stop
monitoring (no navigation away from `/hub`, no `alert()`/`confirm()`); CDN fonts; JS animation loops.

## Approaches

1. **Brief straight into `styles.css` and the shell (picked).** Keeps P15's single token file and
   shared components; every screen picks up the new palette at once.
2. CSS framework / theme library: rejected, adds a dependency and fights the existing tokens.
3. Per-screen stylesheets: rejected, splits the system P15 just unified and collides with P41/P42.

## Decisions

- **Tokens.** Replace P15 values with the brief §2 table; light on `:root`, dark under
  `@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) }` and `[data-theme="dark"]`.
  Add `--soft`, `--accent-line`, `--flame`, `--device-bg`, `--cloud-bg`, `--crit-line`, `--crit-fg`,
  `--crit-text`, `--glow`, `--glow-line`, `--t-2xl`, and new values for `--warn-bg`, `--error-bg`,
  `--info-bg` (chosen to pass contrast with `--fg`/`--warn`/`--error`; pairs added to
  `docs/design/contrast-pairs.json`, `node scripts/contrast-check.mjs` stays green). Type scale per
  brief §3. Focus ring uses `--accent-line`. `button.danger.solid` uses `--crit-fg`. Keep every
  existing token name used elsewhere; "no removed token" is checked by grepping `var(--…)` in `web/src`
  against the defined set.
- **Hub always dark.** A small hook in `Layout` sets `data-theme="dark"` and `color-scheme: dark` on
  `<html>` while the path starts with `/hub`, removes them on leaving, and swaps
  `<meta name="theme-color">` (`#1b1510` dark, `#f6ecd9` light). Unit-tested.
- **Fonts.** Subset both variable TTFs from `docs/design/fonts/` to Latin (+ common punctuation,
  `tnum`, `zero`/slashed-zero features kept) and convert to WOFF2 with fontTools (script in
  `scripts/`, so it can be re-run); copy to `web/public/fonts/` with their `OFL-*.txt`. `@font-face`
  with `font-display: swap`; preload the Atkinson file in `index.html`. Headings, `.brand`, room-name
  class use Literata 600 with `text-wrap: balance`; body Atkinson, line-height 1.5.
- **Mark.** `Mark.tsx` becomes the lantern (`docs/design/mark.svg` geometry), coloured
  `--accent` body + `--flame` flame, so it reads in both themes. Header mark 32 px.
  `web/public/favicon.svg` with the `#a85b0c` / dark-scheme `#f2a54a` switch. Regenerate
  `icon-192.png` / `icon-512.png` (mark ~62% on `#1b1510`); manifest and theme colours `#1b1510`.
- **Icons.** Keep P15's line icons; the hub icon becomes a plain laptop (as in the mockup). Mode-card
  icons in `--accent-line`.
- **Motion primitives.** Tokens `--dur-fast: 150ms`, `--dur: 200ms`, `--ease-out`. A `.awake` class
  (6 s opacity breathing on `::after` with the `--glow` shadow) and `.glow-static`; an `.alarm-pulse`
  (2 × 600 ms ring pulse). Shared transitions list properties explicitly (no `transition: all`).
  `prefers-reduced-motion: reduce` stops breathing (glow static at full), the pulse and the spinner,
  and shortens responses to 0/100 ms. P41 applies `.awake` to tiles; P40 only defines and tests them.
- **Header.** Lantern + "Hearthguard" in Literata 600 on `--card`; household pill uses `--soft`;
  links and buttons keep current behaviour and the ≤480 px layout.
- **Sign-in.** Centered column: mark at 64 px, "Hearthguard" (Literata, `--t-xl`), the one-line
  pitch, **Sign in with Google** (primary, amber) and **Continue as guest**, full-width at phone
  width. Behaviour unchanged.
- **Mode picker.** As `reading-lamp-first-*.png`: mark 64 px, "What is this device?" (Literata
  `--t-xl`), hint line, three full-width cards (icon left, label + blurb, "Last used" note), with a
  hover/focus response using the motion tokens.
- **Try the demo (owner, 2026-11-21).** P40 does not add the button. It ships the style (`.first-cta`
  footer: full-width primary button + the line "Pictures stay home unless something is wrong." in
  `--muted`) as a small `FirstScreenFooter` component that renders nothing without an action, placed
  on both sign-in and the mode picker. P14 passes the real action on whichever screen fits (sign-in is
  the no-login path). Nothing misleading meanwhile.

## Verification

- `cd web && npm test` and `npm run build` pass; new tests for the theme hook and the mode picker footer.
- Token grep clean; contrast check green.
- Playwright screenshots of sign-in, mode picker and header in light, dark and reduced motion (and
  `/hub` forced dark) saved under `docs/design/p40/` and listed in the item's Log.
- `web-design-guidelines` run over `web/src/ui/shell` before closing; `frontend-design` consulted
  while building (installer: `./scripts/install-design-skills.sh`).

## Left to the builder

Exact `--*-bg` banner tints, subset unicode ranges, card spacing, and test structure.
