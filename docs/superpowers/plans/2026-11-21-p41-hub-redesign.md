# P41 Hub redesign ("night watch") Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restyle the laptop hub to the Lamplight brief with the "path of light" hybrid card on top, tiles left, digest + events in a 30rem side column.

**Architecture:** Restyle in place: rewrite `web/src/ui/hub/hub.css`, targeted markup changes in hub components, two small pure helpers (`where.ts`, `awake.ts`). No router/inference/data changes; the only prop added is an optional `awake` on `SourceTile`.

**Tech Stack:** Vite + React + TypeScript, Vitest + Testing Library (`cd web && npm test`), plain CSS with P40 tokens in `web/src/styles.css`.

**Spec:** `docs/superpowers/specs/2026-11-21-p41-hub-redesign-design.md` (read it; brief: `docs/design/brief.md` §5–§7).

Chain: you are already in this item's isolated worktree (`.worktrees/P41`); do not create another. Ask choices and approvals with `AskUserQuestion`. At finishing, run `/pick done P41` first.

## Global Constraints

- English UI, sentence case; no all-caps labels, no eyebrow labels, no monospace.
- No third-party icons, emoji as icons, photos or CDN fonts; drawn SVG only (reuse `web/src/ui/shell/icons.tsx`).
- `--crit-text` for critical text, `--crit-line` for rings; `--crit` only as a fill (and not on the hub). Red only for danger.
- Teal (`--device`, `--device-bg`) = on this laptop; blue (`--cloud`, `--cloud-bg`) = cloud. Everywhere.
- Only one ambient animation (`.awake` on one tile). Responses 150–200 ms on opacity/transform only, never `transition: all`. Reduced motion: no breathing, no pulse.
- Counts: Literata 600 `--t-2xl`, `.tabular`, no count-up animation.
- The hub stays mounted on `/hub` (no route change, no `alert()`/`confirm()`); the rules drawer remains a fixed overlay.
- No changes outside `web/src/ui/hub/**`, `docs/`, and test files, except adding a pair to `docs/design/contrast-pairs.json` if a new colour pair appears.

## Review Focus

1. Huge counts (e.g. 123456 checks, 9999 confirmations) must not overlap pools or the right column at 1920 or 1280 wide — pools show `toLocaleString("en-US")` and the row wraps. (Task 2 test for formatting; Task 7 screenshot at 1280.)
2. Long source/room names must ellipsize without pushing the where-badge off the tile. (Task 4 CSS; Task 7 screenshot uses a long name.)
3. 100+ events: the side column scrolls inside, the page does not grow past the viewport at 1920×1080. (Task 3 CSS; Task 7 screenshot.)
4. A tile that is alarming is never also the awake tile. (Task 1 test.)
5. Opening the rules drawer must not stop monitoring: counts keep updating with the drawer open. (Task 3 test.)

---

### Task 1: Where-badge and awake helpers

**Files:**
- Create: `web/src/ui/hub/where.ts`, `web/src/ui/hub/where.test.ts`, `web/src/ui/hub/awake.ts`, `web/src/ui/hub/awake.test.ts`
- Modify: `web/src/ui/hub/verdict.ts` (export `PATH_BADGE`)

**Interfaces:**
- Produces: `whereBadge(b: TileBadge): { label: string; where: "device" | "cloud" }`
- Produces: `export const PATH_BADGE: Record<PathKind, TileBadge>` (already exists; just export)
- Produces: `awakeSourceId(recent: readonly HubDecision[] | null, sources: readonly { id: string; name: string; room: string }[], alarming: ReadonlySet<string>, now: number, windowMs?: number): string | null` (default `windowMs = 10_000`)

- [ ] **Step 1: Write failing tests** — `where.test.ts`, exact labels:
  - `"on-device"` → `{ label: "On this laptop", where: "device" }`
  - `"cloud ✓"` → `{ label: "Cloud confirmed", where: "cloud" }`
  - `"cloud ✗"` → `{ label: "Cloud said no", where: "cloud" }`
  - `"cloud ?"` → `{ label: "Cloud didn't answer", where: "cloud" }`
  - `"cloud vision"` → `{ label: "Cloud vision", where: "cloud" }`
  - `"audio · cloud"` → `{ label: "Sound checked in the cloud", where: "cloud" }`

  `awake.test.ts`:
  - `"picks the source of the newest device decision within 10 s"`: recent `[{where:"device", at: now-3000, sourceId:"s2", …}]` → `"s2"`
  - `"falls back to name + room when sourceId is missing"` → matching source id
  - `"null when the newest device decision is older than 10 s"`
  - `"ignores cloud decisions"` (newest is cloud, older device within window → that device's source)
  - `"never the alarming tile"`: newest device decision on `s1`, `alarming = new Set(["s1"])` → `null`
  - `"null for null recent"`
- [ ] **Step 2: Run** `cd web && npx vitest run src/ui/hub/where.test.ts src/ui/hub/awake.test.ts` — expect FAIL (modules missing).
- [ ] **Step 3: Implement** both modules; `recent` is newest-first (as `snap.recent`); take the first `where === "device"` entry.
- [ ] **Step 4: Run** the same command — PASS.
- [ ] **Step 5: Commit** `feat(P41): where-badge labels and awake-tile helper`.

### Task 2: Path of light (`HybridStrip`) and `ModelStatus`

**Files:**
- Modify: `web/src/ui/hub/HybridStrip.tsx`, `web/src/ui/hub/hub.css` (strip section), `web/src/ui/hub/components.test.tsx` (HybridStrip block)

**Interfaces:**
- Produces: `export function ModelStatus({ snap, fake }: { snap: HubRouterSnapshot; fake?: boolean })` — renders the model pill (same `modelText`), a `.glow-static` teal dot when tone is `ok`, and when `fake` a pill reading "Fake data".
- `HybridStrip` keeps its props `{ snap, fake?, text? }` but no longer renders the model pill or fake pill (HubScreen renders `ModelStatus`, Task 3).

- [ ] **Step 1: Update/add tests** in `components.test.tsx`:
  - existing `counterText` sentence assertions stay as-is (sentence now in a `.sr-only` element).
  - `"pools show grouped counts"`: snap with `device.checks = 1284`, `cloud.confirmations = 6`, frames total 4 → `getByTestId("pool-device")` has text `1,284`, `pool-cloud` `6`, `pool-frames` `4`.
  - `"not connected shows dashes"`: three pools show `–`, and the "Router not connected yet…" text is present.
  - `"frames without a reason use warn wording"`: withoutCause 3 → `pool-frames` label contains `3 without a reason` and has class `warn`.
  - Move the "Gemini Nano ready" and FAKE DATA assertions to render `<ModelStatus>`; FAKE DATA becomes `"Fake data"`.
  - Details toggle tests unchanged.
- [ ] **Step 2: Run** `cd web && npx vitest run src/ui/hub/components.test.tsx` — FAIL.
- [ ] **Step 3: Implement.** Markup: `section.hub-strip.path` → `div.path-pools[aria-hidden=true]` with three `div.pool` (`data-testid` pool-device/pool-cloud/pool-frames; `.pool-count` Literata, `.pool-label` muted) and two `span.path-line` connectors (`.path-line-1` teal→blue gradient, `.path-line-2` blue→transparent, dashed via `background-image` repeating gradient); `div.path-meta` (right column: sound clips, video clips when > 0, latency medians, text tally with `data-testid="text-tally"`); `p.sr-only` with the full `counterText` sentence; Details toggle + details panel restyled (tabular dd, `--line` row rules, where-coloured cells via `.where-device`/`.where-cloud`). Pools 1–2 get a static radial glow of their colour (`radial-gradient` ~20% alpha behind the count). Remove `ModelStatus` content from the strip.
- [ ] **Step 4: Run** the test file — PASS.
- [ ] **Step 5: Commit** `feat(P41): path of light hybrid card`.

### Task 3: Hub bar, layout and awake wiring (`HubScreen`)

**Files:**
- Modify: `web/src/ui/hub/HubScreen.tsx`, `web/src/ui/hub/hub.css` (layout sections), `web/src/ui/hub/HubScreen.test.tsx`

**Interfaces:**
- Consumes: `ModelStatus` (Task 2), `awakeSourceId` (Task 1), `SourceTile` `awake?: boolean` prop (declared in Task 4; add it to the Props type here if Task 4 is not done yet).

- [ ] **Step 1: Tests** in `HubScreen.test.tsx`:
  - rename button queries `"+ Add"` → `"+ Add a camera"`.
  - `"hub bar holds model status and actions"`: `getByRole("toolbar", { name: "Hub" })` contains "Gemini Nano ready", and buttons Rules, Sounds, "+ Add a camera".
  - `"keeps monitoring while the rules drawer is open"`: with a fake/controllable router, open Rules, then push a snapshot with more device checks; the sr-only sentence updates (e.g. `/2 on-device checks/` after `/1 on-device check/`) while the dialog is still open.
  - `"awake goes to the tile of the newest device decision"`: router snapshot `recent[0] = {where:"device", sourceId: <kitchen>, at: Date.now()}` → kitchen tile article has class `awake`; other tile does not.
- [ ] **Step 2: Run** `cd web && npx vitest run src/ui/hub/HubScreen.test.tsx` — FAIL.
- [ ] **Step 3: Implement.** `div.hub-bar[role=toolbar][aria-label="Hub"]`: `ModelStatus`, spacer, `SoundIndicator`, `ReadAloudToggle`, Rules, Sounds, `+ Add a camera` (class `primary`). Order: bar, `HybridStrip`, banners, main grid. Tiles section keeps `aria-label="Cameras and mics"` with an `h2.sr-only` "Cameras & mics". `.tiles` gets `data-count={hub.sources.length}`. Compute `alarming` = ids whose `alertFor(...) === "critical"`; `awake = awakeSourceId(decisions, sources, alarming, now)`; pass `awake={v.source.id === awake}`.
  CSS: `.container:has(.hub) { max-width: 120rem }`; `.hub-main { grid-template-columns: minmax(0,1fr) 30rem }`; `.hub-side` sticky, `max-height: calc(100dvh - <top offset>)`, flex column, timeline `flex:1; min-height:0; overflow:auto`; `.tiles` `repeat(2, minmax(0,1fr))`, and `repeat(3, …)` when `data-count >= 3` (attribute selectors for 3–9 or `:has(> :nth-child(3))`); `@media (max-width: 1200px)` side column below; `@media (max-width: 900px)` one column.
- [ ] **Step 4: Run** `cd web && npm test` — PASS.
- [ ] **Step 5: Commit** `feat(P41): hub bar, lamp-on-top layout, awake tile`.

### Task 4: Tiles (`SourceTile`)

**Files:**
- Modify: `web/src/ui/hub/SourceTile.tsx`, `web/src/ui/hub/hub.css` (tile section), `web/src/ui/hub/components.test.tsx` (SourceTile block)
- Create (if no fitting glyph in shell icons): `web/src/ui/hub/icons.tsx` with `PhoneIcon`, `FilmIcon` in the same `base()` style as `web/src/ui/shell/icons.tsx`

**Interfaces:**
- Consumes: `whereBadge` (Task 1).
- Produces: `SourceTile` prop `awake?: boolean` (default false).

- [ ] **Step 1: Tests:**
  - `"live: name, room, verdict, badge"` now expects badge text `"On this laptop"` with class `where-device`.
  - `"cloud badge"`: verdict badge `"cloud ✓"` → `"Cloud confirmed"` with class `where-cloud`.
  - `"awake adds .awake"`; `"critical alert adds alert-critical and alarm-pulse, not awake"` (render `awake` + `alert="critical"` → no `awake` class).
  - `"kind icon is an svg, not emoji"`: article contains an `svg[aria-hidden=true]` in `.tile-title`; no text `📷`.
- [ ] **Step 2: Run** `cd web && npx vitest run src/ui/hub/components.test.tsx` — FAIL.
- [ ] **Step 3: Implement.** Title row: icon, room name (`.tile-room`, Literata 500), source name muted, spacer, badge `span.badge.where-badge.where-<where>` with `whereBadge(verdict.badge).label` and `title={verdict.badge}`. Article class: `tile`, `alert-<sev>`, `alarm-pulse` when critical, `awake` when `awake && alert !== "critical"`. Actions become `button.link` row. CSS: `--r-lg`, `overflow:hidden`, filled where-badges (`--device-bg`/`--cloud-bg`), critical 2px `--crit-line` ring (no glow fill), warning 2px `--warn`, room/name ellipsis (`min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap`), audio tile meter `accent-color: var(--cloud)`, state bodies centred muted with drawn icon.
- [ ] **Step 4: Run** `cd web && npm test` — PASS.
- [ ] **Step 5: Commit** `feat(P41): tiles with where-badges, awake glow and alarm ring`.

### Task 5: Events timeline

**Files:**
- Modify: `web/src/ui/hub/EventTimeline.tsx`, `web/src/ui/hub/hub.css` (timeline section), add tests in `web/src/ui/hub/components.test.tsx` (or a new `EventTimeline.test.tsx`)

**Interfaces:**
- Consumes: `PATH_BADGE`, `whereBadge` (Task 1).

- [ ] **Step 1: Tests:** an event with `device` set and `cloud` set → row contains badge `"Cloud confirmed"` (`where-cloud`); a device-only event → `"On this laptop"`; meta line text `"<time> · <room>"`; severity marker keeps `aria-label="critical"`; open alert row has class `highlight`.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement.** Row: meta (`time · room · sourceName`, muted, tabular time), rule name (`.event-name`, colour by severity), badge from `whereBadge(PATH_BADGE[path.kind])`, path text muted only for kinds `pending`, `dismissed`, `fail-open`; alert text; ack line. Severity marker: CSS dot/triangle (`span.event-sev` with `aria-label`), not text glyphs. Highlight: 3px `--crit-line` left bar, `color-mix(in srgb, var(--crit-line) 8%, transparent)` tint. `hub-in` retimed to `var(--dur)` `var(--ease-out)`.
- [ ] **Step 4: Run** `cd web && npm test` — PASS.
- [ ] **Step 5: Commit** `feat(P41): timeline with where-badges`.

### Task 6: Digest, Ask, rules drawer and panels

**Files:**
- Modify: `web/src/ui/hub/digest/DigestCard.tsx`, `web/src/ui/hub/digest/DigestCard.test.tsx`, `web/src/ui/hub/hub.css` (digest, panels, add-source), `web/src/ui/hub/rules/rules.css`, `web/src/ui/hub/rules/RulesDrawer.tsx` only if a class hook is needed for the open transition

- [ ] **Step 1: Tests:** `getByRole("region", { name: "While you were out" })` and heading "While you were out"; answer source pill has class `where-device` for an on-device answer and `where-cloud` for cloud.
- [ ] **Step 2: Run** `cd web && npx vitest run src/ui/hub/digest` — FAIL.
- [ ] **Step 3: Implement.** Title + aria-label "While you were out" (body copy "Nothing happened while you were away." stays). Source pill classes `where-badge where-<device|cloud>`. CSS: digest as `.panel`-style card, Literata `h2` at `--t-lg`, Ask row input styled (`--bg`, `--line`, focus `--accent-line`). `rules.css`: drop `text-transform`/`letter-spacing` on `.rules-group h3`; `.rule-test-where` uses where-badge colours; drawer entrance `@keyframes` opacity + `translateX(1rem)` over `var(--dur)`, none under reduced motion. `.hub-panel`, `.add-source` inputs aligned to tokens (`--s*`, `--r-md`).
- [ ] **Step 4: Run** `cd web && npm test` — PASS.
- [ ] **Step 5: Commit** `feat(P41): digest, Ask, rules drawer and panels restyled`.

### Task 7: Screenshots, guidelines pass, verification

**Files:**
- Create: `docs/design/p41/*.png`
- Scratchpad (not committed): Playwright script

- [ ] **Step 1:** Build and run: `cd web && npm run build` — passes. Start emulators + dev server as in P40 (`web/.env.local` symlinked from the main checkout; Playwright `playwright@1.57.0` in the scratchpad, Chromium `~/.cache/ms-playwright/chromium-1255`, launch args `--use-fake-ui-for-media-stream --use-fake-device-for-media-stream`). Guest sign-in, then `/hub?fakeRouter=1`.
- [ ] **Step 2:** Screenshots at 1920×1080 (dark): `hub-empty.png` (no sources), `hub-live.png` (≥4 sources: this laptop's fake camera, video files from `assets/` or `assets/generated/` via Add a camera → file, one with a long name; one critical event for one source written to the Firestore emulator so its tile shows the alarm ring), `hub-rules-open.png`, `hub-live-1280.png` (1280×800, wrapping check), `hub-reduced-motion.png`. Inspect each against Review Focus 1–3 and fix CSS if needed.
- [ ] **Step 3:** Run the `web-design-guidelines` skill over `web/src/ui/hub` (installed via `./scripts/install-design-skills.sh` if missing); fix in-scope findings; list the rest for P43.
- [ ] **Step 4:** `node scripts/contrast-check.mjs docs/design/contrast-pairs.json` — all pass. `cd web && npm test && npm run build` — pass.
- [ ] **Step 5: Commit** `docs(P41): hub screenshots` (+ any fixes).
