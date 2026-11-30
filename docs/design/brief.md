# Hearthguard design brief: Lamplight, "Reading lamp"

Owner's pick, 2026-11-21 (P39). P40–P43 build to this brief; they do not need to ask the owner
again for anything written here. Spec: `docs/superpowers/specs/2026-11-21-p39-design-direction-design.md`.
Reference mockups: `docs/design/directions/reading-lamp.html` (open from disk; screenshots
`reading-lamp-*.png`). The two variants not picked (`ember-rings`, `night-window`) stay in the
folder as a record and are not to be mixed in.

## 1. Direction

**Homely. The house in the evening, a lamp left on while you're away.** Hearthguard is something
that belongs in a home, not a security console. It is calm by default, so that the one loud thing
(an alert) is unmistakable.

Do:
- Keep the hub warm and quiet: in Dark, walnut surfaces, cream text, amber lamplight; in Light, the
  same lamp by day: parchment, walnut text, amber fills with a darker amber line (P90).
- Use glow only to mean **awake**: a live tile, "Gemini Nano ready", the hybrid flow.
- Keep teal = decided **on this laptop** and blue = decided **in the cloud**, everywhere, in both themes.
- Use the serif (Literata) for headings, room names on screens, and the big hybrid numbers; use
  Atkinson Hyperlegible Next for everything people read or tap.
- Write like a person: sentence case, plain verbs, the app's existing words.

Don't:
- Use red for anything except danger (critical alerts, the alarm tile, destructive buttons).
- Animate anything that isn't awake, and never more than one ambient animation on screen.
- Use all-caps labels, eyebrow labels above headings, or monospace for data.
- Use photos, stock imagery, CDN fonts or third-party icons. Camera tiles show the live feed; empty states use drawn SVG.
- Make it look like surveillance: no crosshairs, scan lines, REC dots or HUD chrome.

Amended 2026-11-22 (owner, P43):
- Painted illustrations (generated, synthetic) are allowed on the first screen (sign-in, mode picker) and
  the empty hub only: lamplit rooms, no people, no text, no screens, palette-matched
  (`web/public/art/`, licences in `assets/generated/P43/LICENSES.md`). Line art stays drawn SVG everywhere
  else (some of it now generated SVG, same rules). Still no photos or stock imagery.
- Quiet UI sounds play on phone screens only ("Seen it", a phone joining the household). Never on the hub
  or a camera node, never over an alarm, a sound action or a spoken alert, and off with the "UI sounds"
  switch on the alerts screen.

Amended 2026-11-28 (owner, P78; `docs/design/p78/decisions.md`):
- Sign-in, the mode picker and join are **always dark**, like the hub (they used to follow the system).
  Alerts, alert detail, household and the phone camera before it goes live still follow the system.
- The painting may fill the whole first screen (sign-in, join) and appear as a fading top band on the
  mode picker. Text sits only where the painting has faded to `--bg`.
- The live phone camera is dark and full-screen and dims itself to a "night light" (black, a faint lantern)
  after 30 s untouched; a tap or any status change wakes it.

Amended 2026-11-28 (owner, hub critique; `.impeccable/critique/`, branch `hub-critique-fixes`):
- The hub has an always-visible **status strip** across the top: one sentence saying whether the home is
  OK and what is watching, the path of light (§6) beside it, and notices below it ordered by severity.
  It replaces the ⓘ panel on the Events card (P78 decision 3) and the stack of full-width banners.
- Without Gemini Nano the strip shows no on-device pools: "Cameras are paused", or one pool of frames
  checked in the cloud with its limit. It never shows an empty laptop pool beside a full cloud one.
- The alarm tile carries **Seen it** and **False alarm** (and Stop siren while it sounds); a critical
  tile stays red until someone answers it.

Amended 2026-11-29 (owner, P90; `docs/superpowers/specs/2026-11-29-p90-dark-light-themes-design.md`):
- Two named themes, **Dark mode** (the look above, unchanged) and **Light mode**, chosen per device from
  the header menu: System, Light, Dark. Until someone chooses, every screen, the hub included, follows the
  system setting. This replaces "the hub is always dark" and the P78 "always dark" list.
- Still dark in both themes: the live phone camera (night light), and what sits on footage: camera tiles
  (`--tile-bg`), person boxes and their labels, the demo picker's select circles. QR codes stay white.

Amended 2026-11-30 (owner, P114; spec §12, copy table `docs/design/p114-copy.md`):
- The audience is anyone with **a place they care about** (a kitchen, a beach, a field, a classroom), not only a
  household caregiver. Pitch: "Turn any phone into a camera and tell it what to watch for." Custom rules lead.
- The look does not change: the lamplit world, the lantern and "calm until it matters" stay. "Homely" describes the
  feel (a lamp left on for you), not the only place it watches.
- UI words: privacy says **your devices** ("Pictures stay on your devices unless something is probably wrong",
  "frames left your devices"); the people screen and its menu item are **People**; the hub's quiet state is
  "All quiet."

## 2. Palette

Token names follow P15's `web/src/styles.css`. New tokens: `--soft`, `--accent-line`, `--flame`,
`--device-bg`, `--cloud-bg`, `--crit-line`, `--crit-fg`, `--crit-text`, `--glow`, `--glow-line`.

| token | Dark mode | Light mode | used for |
|---|---|---|---|
| `--bg` | `#1b1510` walnut | `#f6ecd9` parchment | page |
| `--card` | `#241c15` | `#fffaf0` | tiles, panels |
| `--soft` | `#2f251c` | `#efe2cb` | pills, quiet fills, escalation note |
| `--line` | `#3a2e24` | `#e0cfb3` | borders, dividers |
| `--fg` | `#f3e7d3` cream | `#2a1f16` | text |
| `--muted` | `#b8a690` | `#6b5845` | secondary text |
| `--accent` | `#f2a54a` lamp amber | `#eb9a3c` | primary button fill, mark (dark) |
| `--accent-fg` | `#1b1510` | `#2a1f16` | text on `--accent` |
| `--accent-line` | `#f2a54a` | `#a85b0c` | focus ring, outlines, icons, mark (light) |
| `--flame` | `#ffd27a` | `#a85b0c` | the mark's flame |
| `--device` | `#5fd4c0` teal | `#0b6e62` | "on this laptop" text and counts |
| `--device-bg` | `#12332e` | `#d5eee8` | on-device badge fill |
| `--cloud` | `#93b8ff` blue | `#2450b0` | "cloud" text and counts |
| `--cloud-bg` | `#1b2944` | `#dde6fb` | cloud badge fill |
| `--crit` | `#b8321f` | `#b8321f` | alert block fill |
| `--crit-fg` | `#fff6ee` | `#fff6ee` | text on `--crit` |
| `--crit-line` | `#e0533a` | `#b8321f` | alarm tile ring |
| `--crit-text` | `#ff8a6b` | `#a52a17` | critical text on cards |
| `--error` | `#f87171` (P15) | `#b91c1c` (P15) | form errors |
| `--warn` | `#fbbf24` (P15) | `#9a4a07` (darker than P15's `#b45309`, which is 4.28:1 on parchment) | warnings, "without a reason" |
| `--ok` | `#4ade80` (P15) | `#11703a` (darker than P15's `#15803d`, which is 4.27:1 on parchment) | success |
| `--tile-bg` | `#120d0a` | `#2a2019` | behind camera video |
| `--glow` | `rgba(242,165,74,.20)` | `rgba(235,154,60,.25)` | awake glow |
| `--glow-line` | `rgba(242,165,74,.45)` | `rgba(168,91,12,.40)` | awake outline |

**Contrast (WCAG AA), measured** with `node scripts/contrast-check.mjs docs/design/contrast-pairs.json`.
Every pair passes (text ≥ 4.5:1, UI parts ≥ 3:1):

```
dark:  fg/bg 14.79 · fg/card 13.72 · fg/soft 12.25 · muted/bg 7.65 · muted/card 7.10
       accent-fg/accent 8.83 · accent/bg (UI) 8.83 · device/device-bg 7.58 · cloud/cloud-bg 7.28
       device/card 9.31 · cloud/card 8.41 · crit-fg/crit 5.59 · crit-text/card 7.26 · crit-line/card (UI) 4.36
light: fg/bg 13.71 · fg/card 15.45 · fg/soft 12.56 · muted/bg 5.76 · muted/card 6.49
       accent-fg/accent 7.05 · accent-line/bg (UI) 4.30 · device/device-bg 5.03 · cloud/cloud-bg 5.89
       device/card 5.90 · cloud/card 7.08 · crit-fg/crit 5.59 · crit-line/card (UI) 5.74 · crit-text/card 6.85
status: light ok/bg 5.26 · warn/bg 5.33 · error/bg 5.52 · dark ok/bg 10.37 · warn/bg 10.83 · error/bg 6.53
favicon: mark-mono #a85b0c on a white tab strip (UI) 5.03
```

P40 adds the banner tints (`--warn-bg`, `--error-bg`, `--info-bg`) and any new pair to `contrast-pairs.json`, and the check must stay green.

P90 gives every dark pair a light twin (103 pairs, all passing; `web/src/ui/shell/contrast.test.ts`
runs them and checks each pair's colours are the theme's real tokens). In Light, lines, rings, the mark and
spinners use `--accent-line` (4.30:1 on parchment), never `--accent` (1.94:1), which is for fills only. In
Dark the two are the same colour.

**Theme scoping (P90, replaces "the hub is always dark").** Light tokens on `:root`; dark tokens under both
`@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { … } }` and
`:root[data-theme="dark"]`. The device's choice is saved as `hearthguard.theme` (`web/src/ui/shell/theme.ts`):
System leaves `<html>` without `data-theme`; Light or Dark sets it with `color-scheme` and both
`theme-color` metas. The inline script in `index.html` applies it before the first paint. The live camera
sets `data-theme="dark"` while live and re-applies the saved choice on Stop. Anything that fades into the
page (the painting's fades) mixes from `var(--bg)`, never a fixed walnut, so it lands on the right theme.

## 3. Type

| role | family | weights | licence | file to self-host |
|---|---|---|---|---|
| headings, room names, big numbers | **Literata** (variable, `opsz` + `wght`) | 600 (headings), 500 (sub-heads) | SIL OFL 1.1 | `docs/design/fonts/Literata.ttf` + `OFL-Literata.txt` |
| body, UI, buttons, data | **Atkinson Hyperlegible Next** (variable `wght`) | 400, 700 | SIL OFL 1.1 | `docs/design/fonts/AtkinsonHyperlegibleNext.ttf` + `OFL-AtkinsonHyperlegibleNext.txt` |

Source for both: the `google/fonts` repository (`ofl/literata/`, `ofl/atkinsonhyperlegiblenext/`).
P40 copies them to `web/public/fonts/` with their `OFL-*.txt` next to them, serves them with
`@font-face` + `font-display: swap`, and preloads the body font. Literata's full file is 955 KB:
P40 should subset both to Latin (and convert to WOFF2) if a subsetting tool is at hand, and
otherwise ship them as they are.

Scale (maps onto P15's tokens; body 16 px):
- `--t-sm` 0.875rem (14 px): meta, times, badges
- `--t-md` 1rem: body
- `--t-lg` 1.375rem: section headings (Literata 600)
- `--t-xl` 2rem: screen titles, alert title on the phone (Literata 600)
- `--t-2xl` 2.75rem (new): hybrid counts on the hub (Literata 600, `tabular-nums`)

Line-height 1.5 for body, 1.15 for headings; headings use `text-wrap: balance`. Numbers that
change use `font-variant-numeric: tabular-nums`. Atkinson Next draws a slashed zero; that is
intended (it is a legibility feature), so keep it.

## 4. Mark

`docs/design/mark.svg` (two-colour: amber phone, pale arcs; for dark backgrounds) and
`docs/design/mark-mono.svg` (`currentColor`; on light backgrounds use it in `--accent-line`). A
phone camera under two signal arcs, the app icon (P128) drawn as a line mark: "any phone becomes a
camera". It replaced the P39 lantern on 2026-11-30 (P129, owner), which replaced P15's shield.
Renders: `mark-sizes.png` (16, 32 and 128 px on dark and light), `mark-512.png`.

- The header shows the mark at 28–40 px beside "Hearthguard" in Literata 600.
- App icons (`web/public/icons/icon-192.png`, `icon-512.png`, P40): the two-colour mark centred on
  `--bg` dark (`#1b1510`), mark at about 62% of the icon, so maskable safe-zone cropping keeps the
  ring handle. Update `manifest.webmanifest` `background_color` / `theme_color` to `#1b1510`.
- Favicon: not `mark.svg` as is (amber `#f2a54a` is about 2:1 on a light tab strip). Use a
  favicon SVG with `fill="#a85b0c"` by default and a
  `<style>@media (prefers-color-scheme: dark) { … #f2a54a … }</style>` switch inside it.

## 5. Motion

One rule: **only awake things move, slowly; everything a person does gets a quick, quiet answer.**

- **Awake glow (the only ambient animation).** The tile that is currently live (just checked a
  frame) "breathes": its glow goes from 0.6 to 1 opacity and back over **6 s**, `ease-in-out`,
  infinite. Implement it as a `::after` pseudo-element carrying the `--glow` shadow, animating
  **opacity only** (compositor-only, so it is cheap while the hub runs inference). At most one tile
  breathes at a time; the "Gemini Nano ready" dot and the hybrid pools glow statically.
  (The mockup animates `box-shadow` for brevity; this section wins.)
- **Responses** (open the rules drawer, expand details, press a button): 150–200 ms, `ease-out`,
  on `opacity` and `transform` only. List properties explicitly (never `transition: all`).
- **Counts** in the hybrid flow update without animation (no count-up); they are data.
- **Alerts don't move to get attention.** Colour does it (§7). Optional: when a new alarm
  arrives, the alarm tile's ring pulses twice (2 × 600 ms) and then stays solid.
- **Reduced motion** (`prefers-reduced-motion: reduce`): no breathing (the glow stays at full,
  static), no alarm pulse; responses become instant or a 100 ms fade.
- No JS-driven animation loops on the hub; CSS only.

## 6. Signature hybrid visual: "the path of light"

The hybrid strip on the hub (`HybridStrip.tsx`) becomes one wide card across the top:

```
( 1,284 )────────────( 6 )─ ─ ─ ─ ─ ─ ─( 4 )                2 sound clips checked in the cloud
 on-device checks    cloud confirmations  frames left the home,   on-device 1.4 s median · cloud 3.1 s median
                                          all with a reason
```

- Three "pools of light", left to right: **on-device checks** (count in `--device`), **cloud
  confirmations** (`--cloud`), **frames left the home** (`--fg`). Each count is Literata 600 at
  `--t-2xl` with its label under it in `--muted`. Each of the first two pools sits on a soft
  radial glow of its own colour (about 20% alpha), so it reads as a pool of lamplight.
- A 2 px line joins them: teal fading to blue between the first two, and blue fading to nothing
  towards the third. The light thins as fewer checks go further from home. That is the story:
  most decisions stay on the laptop, few go to the cloud, and very few pictures ever leave.
- The secondary line (sound clips, video clips, median latencies) sits at the right in
  `--t-sm` `--muted`. The existing "Details" disclosure and model pill stay; the model pill moves
  to the header ("Gemini Nano ready" with a glowing teal dot).
- When frames left **without** a reason (`framesUploadedWithoutCause > 0`), the third pool's
  label uses the current wording ("… frames left the home, N without a reason") in `--warn`.
- Not connected yet: the pools show "–" in `--muted` with the current "Router not connected yet…" text.
- **Per tile:** each camera tile ends with a badge saying where its last verdict was decided:
  teal "On this laptop" or blue "Cloud confirmed", plus the existing verdict line
  ("On-device: match 82% · Cloud: confirmed 91%") in `--muted`. The timeline uses the same badges.

## 7. Critical alert ("alerts break the calm")

- **Phone alert detail** (P42): the header is a full-width solid `--crit` block with `--crit-fg`
  text: "Kitchen · 22:02" (14 px, 600), the rule name as the title (Literata 600, `--t-xl`), and
  the alert text under it. Then the snapshot (rounded `--r-md`), the verdict line in `--muted`,
  the escalation countdown in a `--soft` box (copy suggestion: "If nobody answers, Dana gets this
  alert in 0:42." with the time in `tabular-nums`), then **Seen it** (primary, amber) and **False
  alarm** side by side, 52 px tall, then "Read aloud". Both themes use the same red block.
- **Hub alarm tile** (P41): 2 px `--crit-line` ring, the verdict ("Unattended fire") in
  `--crit-text` bold. No red fill on the hub; the red block is for the phone.
- Info and warning events never use red; they use `--fg` and `--warn`.

## 8. Notes per item

- **P40 (visual system v2 and first screen):** tokens (§2) with theme scoping, fonts (§3), mark and
  icons (§4), motion primitives (§5: the breathing `::after`, the response transition tokens,
  reduced-motion handling), header with the new mark. Restyle the mode picker as in
  `reading-lamp-first-*.png`: the mark at 64 px, "What is this device?", three mode cards with
  line icons in `--accent-line`, and the demo button at the bottom. Run `frontend-design` while
  building and `web-design-guidelines` on the shell before closing.
- **P41 (hub, "night watch"):** always dark; the path of light (§6), tiles with where-badges, the
  alarm tile (§7), timeline badges, the digest panel ("While you were out") and Ask-your-home in
  `.panel` cards. The layout is P41's own open question; the mockup uses today's layout (tiles left,
  440 px side column) as a starting point only. Use `frontend-design` and Impeccable's
  `reference/layout.md` while deciding.
- **P42 (phone screens):** alert detail per §7; the alerts feed uses the same red only for
  critical rows; node and household screens follow the system theme. Touch targets ≥ 44 px
  (alert buttons 52 px). Check on the Pixel 7a in both themes.
- **P43 (audit and polish):** run `web-design-guidelines` over `web/src/ui`, then Impeccable's
  `reference/critique.md` and `reference/polish.md` by hand (its engine is not installed, §9), and
  re-run `scripts/contrast-check.mjs` with any pairs P40–P42 added.
- **P90 (Dark mode and Light mode):** the theme choice in the header menu (§1 amendment, §2 Theme
  scoping). Shots of every screen in both themes, and the notes, are in `docs/design/p90/`.

Copy suggestions shown in the mockups that are **not** in the app today (each item decides):
"Pictures stay home unless something is wrong." (first screen), the escalation countdown line
(alert), "On this laptop" / "Cloud confirmed" badges (tiles, timeline), "While you were out"
(digest panel title).

## 9. Skills

Installed by `./scripts/install-design-skills.sh` into `.claude/skills/` (gitignored); verdicts in
`.claude/skills/README.md`:

| skill | verdict | use it for |
|---|---|---|
| `frontend-design` (Anthropic) | keep | aesthetic decisions while building P40–P42 |
| `ui-ux-pro-max` | keep; never use `--preview` (it links Google Fonts from the CDN) | `python3 .claude/skills/ui-ux-pro-max/scripts/search.py "<q>" --domain ux` for UX checks |
| `web-design-guidelines` (Vercel) | keep; rules bundled, no network | P43's audit, and a pre-close check in P40–P42 |
| `impeccable` | guidance only: its engine (native binary download, network pings, edit hooks) is not installed | `reference/critique.md`, `polish.md`, `layout.md`, `typeset.md` read directly; screenshots with Playwright instead of `impeccable shot` |
