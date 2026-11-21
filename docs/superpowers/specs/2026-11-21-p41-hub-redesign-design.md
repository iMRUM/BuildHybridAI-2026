# P41 — Hub redesign ("night watch"): design

Queue item: `docs/queue/items/P41-hub-redesign-night-watch.md`. Brief: `docs/design/brief.md`
(Lamplight, "Reading lamp"), especially §5 motion, §6 path of light, §7 alarm tile, §8 P41.
Reference mockup: `docs/design/directions/reading-lamp-hub-dark.png` / `reading-lamp.html`.

Chain instructions (carry into the plan):
- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P41` first.
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of `superpowers:writing-plans`.

## Intent

The laptop hub is the main shot of the demo video and the first thing a judge sees. Restyle it
to the Lamplight brief so it reads as "a lamp left on at home", and make the hybrid strip the
signature visual: **the path of light**, where most decisions stay on the laptop, few go to the
cloud, and very few pictures leave the home.

## Goals

- Hub restyled to the brief: hub bar, path of light, tiles (where-badges, awake glow, alarm
  ring), timeline (badges), digest ("While you were out") + Ask-your-home, rules drawer, sounds
  and add-source panels.
- At 1920×1080 the path of light, the tiles and the events read with equal weight, with no page
  scroll for up to 6 sources.

## Non-goals

- No router, inference, trigger, rules-model or data changes. Props and hooks stay as they are.
- No shell/header edits (`web/src/ui/shell` is P40's area; P43 polishes across `web/src/ui`).
- No phone screens (P42). No light theme for the hub.

## Anti-goals (failure even if it "works")

- The hub stops monitoring while the UI changes: no route change away from `/hub`, no
  `alert()`/`confirm()`, the rules drawer stays an overlay over a mounted hub.
- Surveillance look: no crosshairs, scan lines, REC dots, HUD chrome, all-caps labels, monospace.
- More than one ambient animation on screen; anything animating except the one awake tile.
- Red used for anything but danger.

## Constraints

Standing constraints from `docs/queue/README.md` (English UI; no unlicensed media, fonts or
icons: own SVG only, P40's `web/src/ui/shell/icons.tsx`; no CDN). P40 tokens and primitives:
`--crit-text` for critical text, `--crit-line` for rings, `--crit` is a fill only
(`tokens.test.ts`); `.awake`, `.glow-static`, `.alarm-pulse`, `.tabular`, `.sr-only` exist in
`web/src/styles.css`. Contrast stays AA (`scripts/contrast-check.mjs`); any new colour pair goes
into `docs/design/contrast-pairs.json`.

## Approaches

1. **Restyle in place (chosen).** Rewrite `hub.css`, make targeted markup changes in
   `HybridStrip`, `SourceTile`, `EventTimeline`, `HubScreen`, `DigestCard`, `rules.css`. Keeps
   props, hooks and most tests.
2. New parallel component set: duplicates the hub, breaks ~1,000 lines of tests, against "visual only". Dropped.
3. CSS only: the strip is one joined sentence today, so pools cannot be drawn. Dropped.

Layout (owner, 2026-11-21): **"Lamp on top"**, chosen over a three-column flow with a vertical
path and a bottom "threshold" path.

## Design

### Layout at 1920×1080 (dark, always)

```
┌ shell header (P40, unchanged) ─────────────────────────────────────────┐
│ hub bar:  ● Gemini Nano ready  [Fake data]     🔊  Read aloud  Rules  Sounds  [+ Add a camera] │
│ ┌ path of light (full width card) ─────────────────────────────────────┐ │
│ │ (1,284)━━━━━━━━━( 6 )─ ─ ─ ─ ─ ─( 4 )        2 sound clips checked…  │ │
│ │ on-device checks  cloud confirm.  frames left…  on-device 1.4 s · …  │ │
│ └──────────────────────────────────────────────────── Details ▾ ──────┘ │
│ banners (only when present)                                            │
│ ┌ tiles (main) ───────────────────────────┐ ┌ side 30rem ─────────────┐ │
│ │ [tile] [tile] [tile]                    │ │ While you were out      │ │
│ │ [tile] [tile] [tile]                    │ │ [Ask your home…   ] Ask │ │
│ │                                         │ ├─────────────────────────┤ │
│ │                                         │ │ Events (scrolls inside) │ │
│ └─────────────────────────────────────────┘ └─────────────────────────┘ │
```

- Hub container uses the full 1920 width (max about 120rem) with `--s*` side padding.
- Main grid: `minmax(0, 1fr) 30rem`. The side column is sticky and as tall as the viewport
  below the path card; the events list scrolls inside it. Digest card sits above, compact.
- Tiles keep a 16:9 uncropped video. Columns: 2 when there are 1–2 sources, 3 when there are
  3+ (e.g. a `data-count` on `.tiles` or `:has()` selectors). At 1920×1080, up to 6 sources are
  fully visible without page scroll; 7+ scroll the page, which is fine.
- Below 1200 px wide: side column drops under the tiles; below 900 px: one column (today's
  behaviour kept).

### Hub bar (new, inside `HubScreen`)

Replaces the "Cameras & mics" head row. Left: the model status pill (moved out of the strip;
`HybridStrip.tsx` exports it, e.g. `ModelStatus({ snap })`, same `modelText` logic), with a
`.glow-static` teal dot when "Gemini Nano ready"; warn/bad tones keep their colours. The fake
pill reads "Fake data" (sentence case per the brief; update its test). Right: `SoundIndicator`,
`ReadAloudToggle`, **Rules**, **Sounds** (both `aria-expanded`, as now), and **+ Add a camera**
as the one amber primary button (hidden while adding, as now). "Cameras & mics" stays as a
heading for the tiles section (sr-only or a small Literata `h2`; builder's call), so the
landmark names stay.

### Path of light (`HybridStrip`)

Per brief §6:
- Three pools: on-device checks (`--device`), cloud confirmations (`--cloud`), frames left the
  home (`--fg`). Count: Literata 600, `--t-2xl`, `.tabular`, no count-up. Label under it in
  `--muted`. Pools 1 and 2 sit on a soft static radial glow of their colour (~20% alpha);
  pool 3 has none.
- A 2 px connector: teal→blue gradient between pools 1–2; blue fading to transparent (dashed or
  thinning) between 2–3. Pure CSS.
- Right column, `--t-sm` `--muted`: sound clips line, video clips line (only when > 0), the
  latency medians line, and the P36 text tally line (`data-testid="text-tally"` kept).
- Frames without a reason > 0: pool 3 label uses the current wording ("N frames left the home,
  M without a reason") in `--warn`.
- Not connected: pools show "–" in `--muted`, and the current "Router not connected yet…" /
  "Starting the hybrid loop…" text shows in the card.
- **Accessibility and tests:** the visual pools are `aria-hidden`; the existing full sentence
  from `counterText` stays in the DOM as `.sr-only`, so screen readers get one coherent line and
  the existing tests keep matching it.
- "Details" toggle stays (bottom right of the card); the details `dl` and the decisions table get
  restyled (tabular numbers, `--line` rules, where-coloured "on-device"/"cloud" cells). The
  "locked" notice stays inside the card.

### Tiles (`SourceTile`)

- Card `--card`, `--r-lg`, 1px `--line`; video area `--tile-bg`. Room name in Literata (500)
  as the tile title, source name and kind icon (P40 `CameraIcon`/`MicIcon`/`HubIcon`-style
  drawn SVG replacing the emoji; add a phone/file glyph to `hub/` if none fits) in `--muted`.
- Where-badge per brief §6: filled pill, teal "On this laptop" on `--device-bg`, blue "Cloud
  confirmed" on `--cloud-bg`. Mapping from `verdict.badge` (today "on-device…" / cloud
  strings) to the two labels is the builder's; keep the original badge text available (title or
  sr-only) if tests need it, or update tests.
- Verdict line as now (tone colours; critical uses `--crit-text` bold), then "· 12 s ago".
- **Awake:** at most one tile gets `.awake`: the source of the most recent device decision
  (`snap.recent[0]`, matched by `sourceId`, else name+room as `tileVerdict` does) if it is within
  the last ~10 s and the tile is live and not alarming. Computed in `HubScreen`, passed as a new
  optional boolean prop `awake` (additive; existing props unchanged).
- **Alarm** (`alert === "critical"`): 2 px `--crit-line` ring, no red fill, `.alarm-pulse`
  (pulses twice on mount, then solid). Warning: 2 px `--warn` ring, no pulse.
- Actions (Ping, Show QR, Remove + inline confirm) become a quiet row of link buttons; touch
  targets ≥ 36 px on the hub.
- Audio-only tile: drawn mic icon + level meter styled in `--cloud` (sound goes to the cloud).
- State bodies (connecting, ended, error, needs-input): centred `--muted` text on `--tile-bg`
  with a drawn icon; buttons use the secondary style.

### Events timeline (`EventTimeline`)

- Card with Literata "Events" heading. Row: "22:02 · Kitchen" meta in `--muted` `--t-sm`
  (tabular time), rule name (critical in `--crit-text` 600, warning in `--warn`, info `--fg`),
  then a where-badge from `decisionPath` kind: device → "On this laptop"; device-cloud-confirmed,
  cloud-audio, cloud-vision → "Cloud confirmed"/"Cloud" (builder picks exact words per kind,
  keeps "cloud said no" and "cloud didn't answer" as muted text); the existing path text stays as
  a muted line for the detailed kinds. Alert text and ack line as now.
- Severity glyphs ▲●· become a small coloured dot/triangle in SVG or CSS (aria-label kept).
- Highlighted open alert: left 3 px `--crit-line` bar, very soft background tint, no red fill.
- New-row entrance: 150–200 ms opacity/translate (existing `hub-in`, retimed to tokens),
  disabled under reduced motion.

### Digest and Ask (`DigestCard`)

- Same `.panel`-style card; title "While you were out" in Literata (the `aria-label` may stay
  "While you were away" or follow the title; builder keeps tests green). Since-line muted.
- Answer source pill uses the where-badge colours (device teal, cloud blue) instead of today's
  ok/warn colours; latency muted.
- Ask input + button on one row; input styled like other inputs (`--bg`, `--line`, focus ring
  `--accent-line`). Privacy note `--t-sm` muted.

### Rules drawer, Sounds, Add source, Test actions

- Rules drawer stays a fixed overlay (`.drawer`) over the mounted hub. Restyle `rules.css` to the
  tokens: group headings lose uppercase/letter-spacing (brief: no all-caps), Literata `h2`,
  rule rows as cards, `rule-test-where` uses the where-badge. Drawer open/close uses the response
  transition (opacity + transform, 150–200 ms), instant under reduced motion.
- Sounds, Add source and Test actions panels: `.panel` cards with the shared input styles; no
  structural change.

### Banners

Keep `.banner` variants from P40; they sit between the path card and the main grid.

## Verification

- `cd web && npm test` and `npm run build` pass (update tests only for intentional text/markup
  changes: "Fake data", badge labels, digest title).
- Contrast check stays green.
- Screenshots at 1920×1080 with Playwright (P40 recipe: `playwright@1.57.0` in the scratchpad,
  Chromium at `~/.cache/ms-playwright/chromium-1255`, emulators, `web/.env.local` symlinked):
  hub with live sources (fake router, ≥4 sources incl. one critical alarm tile and one audio-only
  tile) and with no sources, plus the rules drawer open. Saved under `docs/design/p41/` and
  listed in the item Log.
- **Dark only:** the *Done when* asks for light and dark, but the hub is always dark (owner,
  P39; P40 `useHubTheme`). The Log records this; no light hub screenshots.
- Monitoring while the drawer is open: a test (or screenshot run) shows decisions/counts keep
  updating with the drawer open (hub stays mounted; e.g. fake router counts advance).
- Pre-close: run `web-design-guidelines` over `web/src/ui/hub` and fix what it finds that is in
  scope.

## Left to the builder

Exact spacing, the connector drawing technique, icon glyphs for phone/file sources, exact badge
words per decision kind, how the `awake` source is matched, and whether "Cameras & mics" is
visible or sr-only.
