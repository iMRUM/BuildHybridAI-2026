# P43 Design Audit and Polish Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix every audit finding and carried minor in `web/src/ui`, apply a hand + Gemini critique/polish to the hub and phone alert, generate and wire in SVG art, two illustrations and UI sounds on the quota (on the Pi), and deploy.

**Architecture:** `tools/mediagen` gains `svg`, `image`, `sound` kinds and a `critique` command; P43 prompts live in `tools/mediagen/prompts-p43.json` selected by `MEDIAGEN_PROMPTS`; `pi.sh` forwards that env and runs `critique`. The web app gets fixes in place, a small `web/src/ui/uiSounds.ts` module, art components under `web/src/ui/art/`, and illustrations in `web/public/art/`.

**Tech Stack:** Python 3 stdlib + ffmpeg + curl (Vertex AI REST via clipgen's `Vertex`), Vite + React + TypeScript, Vitest + Testing Library, Playwright (scratchpad install, P40 method), Firebase Hosting.

**Spec:** `docs/superpowers/specs/2026-11-22-p43-design-audit-and-polish-design.md`

## Global Constraints

- English UI; no unlicensed media/logos/fonts; no CDN fonts; no secrets, Pi address, user or key path in the repo.
- Hub: never leave `/hub`, never `alert()`/`confirm()`; dark only.
- Motion: response transitions on `opacity`/`transform` only, 150–200 ms, `ease-out`, listed explicitly; one ambient animation max; reduced motion honoured.
- Red only for danger. Teal = on this laptop, blue = cloud.
- Phone touch targets ≥ 44 px (alert buttons 52 px); hub controls ≥ 36 px.
- Quota project `fbailogic26vrt-3058`; every call refused after 2026-11-23 23:59 PT without `--i-know-its-billed` (clipgen guard). Never pass that flag.
- Generated keepers: `assets/generated/P43/` + `LICENSES.md` + `prompts.json`. Raw outputs stay on the Pi (`~/hearthguard-media/tools/mediagen/.out`).
- Raster illustrations: WebP ≤ 120 KB, first screen + empty hub only, decorative (`alt=""`). UI sounds: ≤ 30 KB, about −24 LUFS, phone screens only (not node, not hub), never during an alarm/siren/speech, behind a persisted switch (on by default).
- Every commit ends with the session's attribution lines.

## Execution order

Tasks 1 → 2 → 7 → 3 → 4 → 5 → 6 → 8 → 9 → 10: the quota work (generation, first critique) starts before the laptop fixes so it lands inside the free window.

## Review Focus

1. An SVG from Gemini with `<script>`, `on*=` attributes, `href`/`xlink:href` to anything but `#id`, `<foreignObject>`, `<text>` or `<image>` must be rejected, not saved. (Task 1 test `test_svg_rejects_unsafe`.)
2. An open critical alert older than a newer "no match" decision still paints the tile red; acknowledging or dismissing it returns the tile to the router verdict. (Task 3 tests.)
3. Undo on Remove/Revoke: hiding the page during the 8 s delay commits the write at once; Undo after commit is impossible (the toast is gone). (Task 6 tests.)
4. A UI sound requested while an alarm/siren/speech is playing, or with the switch off, plays nothing. (Task 8 tests.)
5. The `/hub` head script sets dark before first paint even when the system scheme is light, and does nothing on other paths. (Task 4 test.)

---

### Task 1: mediagen `svg`, `image`, `sound` kinds and `keep.py --item`

**Files:**
- Modify: `tools/mediagen/generate.py`, `tools/mediagen/keep.py`, `tools/mediagen/README.md`
- Test: `tools/mediagen/test_generate.py`, `tools/mediagen/test_keep.py`

**Interfaces:**
- Consumes: clipgen's `Vertex.call(endpoint, body, model)`, `inline_data(name, resp)`, `ffmpeg(name, args, dest)`, `still_body`-style `generateContent` bodies.
- Produces: `kind(entry) in {"video","music","svg","image","sound"}`; `out_path(entry)` → `.mp4`/`.mp3`/`.svg`/`.webp`/`.mp3` (sound) under `OUT`; `svg_problems(text: str) -> list[str]` (empty = safe); env `MEDIAGEN_SVG_MODEL` (default `gemini-2.5-pro`), `MEDIAGEN_IMAGE_MODEL` (default `gemini-2.5-flash-image`); entry fields: `svg` entries `{name, kind, prompt, viewBox}`, `image` `{name, kind, prompt, seed, aspectRatio}`, `sound` `{name, kind, prompt, seed, startSec, lengthSec}`; spec top-level `svgRules` (string appended to every svg prompt) and `imageNegativePrompt`. `keep.py --item P43` writes to `assets/generated/P43/` (default `P51`; `MEDIAGEN_ASSETS` still overrides).

- [ ] **Step 1: Failing tests** (fake curl extended: `*:generateContent` returns text when body contains `"responseMimeType"`-free text request → `{"candidates":[{"content":{"parts":[{"text":"<svg ...>"}]}}]}` from `$FAKE_DIR/svg.txt`, or `inlineData` PNG from `$FAKE_DIR/png.b64` when body has `"IMAGE"`):
  - `test_svg_written_and_stripped`: reply wrapped in ```` ```svg ... ``` ```` → `.out/a.svg` holds only `<svg …>…</svg>`, root `viewBox` equals the entry's.
  - `test_svg_rejects_unsafe`: for each of `<script>`, `onload="x"`, `href="https://x"`, `<foreignObject>`, `<text>`, `<image` → exit 1, no file; `svg_problems` names the problem.
  - `test_image_webp_under_cap`: writes `.out/i.webp`, `ffprobe` codec `webp`, size ≤ 120_000 bytes, width ≤ 1600.
  - `test_sound_trimmed_and_faded`: fake Lyria wav 3 s → `.out/s.mp3` duration within ±0.05 s of `lengthSec` (use 0.8), mono.
  - `test_dry_run_svg_includes_rules`: `--dry-run` body text contains `svgRules`.
  - keep: `test_keep_item_dir`: `--item P43` with `MEDIAGEN_ASSETS` unset but `MEDIAGEN_ASSETS_ROOT=<tmp>` writes `<tmp>/P43/LICENSES.md` whose header names "item P43"; svg rows have kind `svg` and model `gemini-2.5-pro`.
- [ ] **Step 2:** `python3 -m unittest discover -s tools/mediagen -p 'test_*.py'` → the new tests FAIL.
- [ ] **Step 3: Implement.**
  - `svg_body(spec, e)`: `generateContent`, text part = `e.prompt + "\n" + spec["svgRules"] + f"\nRoot viewBox: {e['viewBox']}. Reply with the SVG only."`; `generationConfig.temperature 0.4`.
  - `generate_svg`: take the first text part, strip code fences, slice from `<svg` to last `</svg>`, reject if `svg_problems` non-empty (parse with `xml.etree.ElementTree`; checks: tags `script|foreignObject|text|image`, any attribute starting `on`, any `href` not starting `#`, root not `svg`, root `viewBox` ≠ entry's) → write; then if `svgo` is on PATH run `svgo --multipass`, else leave as is.
  - `generate_image`: body like clipgen `still_body` with `imageConfig.aspectRatio = e["aspectRatio"]` and `Avoid: {spec['imageNegativePrompt']}`; ffmpeg `-vf scale='min(1600,iw)':-2 -c:v libwebp -q:v 70`; if > 120 KB retry at `-q:v 50` then `scale=1200`.
  - `generate_sound`: Lyria `predict` like `generate_music`; ffmpeg `-ss startSec -t lengthSec -af "afade=t=in:d=0.02,afade=t=out:st={lengthSec-0.25}:d=0.25,loudnorm=I=-24:TP=-3" -ac 1 -b:a 64k`.
  - Dispatch in `main()` by kind; `model_for` returns the right model per kind.
  - `keep.py`: `--item` (default `P51`); `ASSETS = MEDIAGEN_ASSETS or (MEDIAGEN_ASSETS_ROOT or repo/assets/generated)/item`; header text names the item; `negativePrompt` per kind (`imageNegativePrompt` for image, `svgRules` for svg, `musicNegativePrompt` for music/sound).
  - README: new kinds, `--item`, P43 prompts file.
- [ ] **Step 4:** Same command → all PASS (old P51 tests too).
- [ ] **Step 5:** Commit `feat(P43): mediagen svg, image and sound kinds; keep --item`.

### Task 2: P43 prompts, `critique` command, Pi runs (start the batch)

**Files:**
- Create: `tools/mediagen/prompts-p43.json`, `tools/mediagen/critique.py`, `tools/mediagen/test_critique.py`
- Modify: `tools/mediagen/pi.sh`, `tools/mediagen/test_pi.py`, `tools/mediagen/test_prompts.py`, `tools/mediagen/README.md`

**Interfaces:**
- Consumes: Task 1 kinds; clipgen `Vertex`, `check_deadline`, `access_token`.
- Produces: `python3 tools/mediagen/critique.py --shots <dir> --out <file.json> [--brief docs/design/brief.md] [--refs <md>...]` writing `{"model":…, "date":…, "findings":[{"screen","area","finding","severity":"high|medium|low","brief_section","suggestion"}]}`; env `MEDIAGEN_CRITIQUE_MODEL` (default `gemini-2.5-pro`). `pi.sh run` forwards `MEDIAGEN_PROMPTS` (basename; file rsynced) ; `pi.sh critique <local shots dir>` rsyncs shots + brief + Impeccable refs to `~/hearthguard-media/critique/`, runs `critique.py` in the background (log `critique.log`), `pi.sh critique-fetch` brings `critique.json` back to `docs/design/p43/critique-<n>.json` (n = next free number).

- [ ] **Step 1: Prompts file.** `prompts-p43.json` with `svgRules` (single `stroke="currentColor"`, `fill="none"` except tiny accents with `fill="currentColor"`, stroke-width 1.5–2, round caps/joins, no text, no gradients, no filters, no external refs, ≤ 40 elements, warm homely line style matching a hanging-lantern mark), `imageNegativePrompt` ("people, faces, hands, text, letters, numbers, logos, brands, screens, monitors, phones, cameras, CCTV, photorealistic photo, stock photo, cold blue light"), `negativePrompt` and `musicNegativePrompt` copied from `prompts.json`, entries:
  - svg (2 seeds each by prompt variant suffix `-a`/`-b`): `svg-empty-alerts` (viewBox `0 0 160 120`, a quiet doorway with a lamp glowing inside), `svg-empty-events` (`0 0 160 120`, an open notebook beside a small lantern), `svg-join-card` (`0 0 160 120`, a key hanging under a lantern, a home's front door ajar).
  - image (3 seeds each): `img-first-screen-{a,b,c}` (aspectRatio `16:9`: a cosy living room at dusk seen from a doorway, a single reading lamp on, walnut wood, cream walls, warm amber light, painterly gouache illustration, soft grain, no people), `img-empty-hub-{a,b,c}` (`16:9`: a lamp on a side table in a dark warm room at night, the lamp's pool of light on the table, painterly gouache, lots of calm dark space at the top).
  - sound (3 seeds each, lengthSec 0.8–1.2, startSec 0.5): `snd-seen-it-{a,b,c}` (single soft wooden marimba note, warm, short decay, no melody), `snd-phone-joined-{a,b,c}` (two warm ascending felt-piano notes), `snd-rule-saved-{a,b,c}` (one low soft woodblock tick).
  `test_prompts.py` gains: P43 prompts contain none of the banned words (faces/text/logo/brand) outside the negative prompts; every image entry has `aspectRatio`; every svg entry has `viewBox`.
- [ ] **Step 2: Failing tests.** `test_critique.py` with fake curl: `test_findings_json_shape` (two PNGs → one `generateContent` call per shot, each body carries the image as `inlineData` `image/png`, the brief text and the refs text; output JSON has `findings` with the six keys, `screen` = file stem); `test_bad_json_is_reported` (model returns non-JSON → that shot logged as error, exit 1, others still written); `test_deadline` (`CLIPGEN_NOW` after deadline → exit 3, no call). `test_pi.py`: `run` with `MEDIAGEN_PROMPTS=…/prompts-p43.json` rsyncs that file and the remote command exports `MEDIAGEN_PROMPTS=tools/mediagen/prompts-p43.json`; `critique` subcommand rsyncs the shots dir.
- [ ] **Step 3:** Run `python3 -m unittest discover -s tools/mediagen -p 'test_*.py'` → FAIL.
- [ ] **Step 4: Implement** `critique.py` (`generationConfig.responseMimeType "application/json"`, a system-style text: "You are a senior product designer reviewing one screen of Hearthguard against its design brief and the attached critique/polish checklists. Return JSON {findings:[…]} with the keys …; only concrete, visible issues; cite the brief section."), and the `pi.sh` changes (`MEDIAGEN_PROMPTS` forwarded; `critique`, `critique-fetch`; `status` also shows `critique.log`).
- [ ] **Step 5:** Tests PASS. Commit `feat(P43): P43 prompts, critique command, pi.sh critique`.
- [ ] **Step 6: Start the batch on the Pi.** `export REVIEW_HOST=… REVIEW_USER=… REVIEW_KEY=~/.ssh/hearthguard_pi` (values from memory, shell only), `python3 tools/mediagen/generate.py --dry-run` with `MEDIAGEN_PROMPTS=tools/mediagen/prompts-p43.json` (check bodies), then `MEDIAGEN_PROMPTS=$PWD/tools/mediagen/prompts-p43.json bash tools/mediagen/pi.sh run`; `pi.sh status` until it shows progress. Refresh with `pi.sh token` every ~50 min while it runs. Before the batch, verify the three default model ids exist on Vertex (Context7 / Vertex docs); override via env if renamed.

### Task 3: Alarm tile shows the open alert

**Files:**
- Modify: `web/src/ui/hub/verdict.ts` (`tileVerdict`), `web/src/ui/hub/EventTimeline.tsx` (export unchanged)
- Test: `web/src/ui/hub/verdict.test.ts`

**Interfaces:**
- Consumes: `isOpenAlert(e: EventDoc): boolean` from `EventTimeline.tsx`.
- Produces: `tileVerdict` unchanged signature; when an event `e` with `e.sourceId === source.id`, `isOpenAlert(e)` and `e.severity === "critical"` exists, it returns `fromEvent(e, rules)` (tone `crit`) regardless of decisions.

- [ ] **Step 1: Failing tests** in `describe("tileVerdict")`: `"an open critical alert wins over a newer no-match decision"` (decision `outcome: "no_match"` at 300, event critical `ack: null` at 200 → `tone: "crit"`, text contains the rule name); `"acknowledged alert falls back to the router verdict"` (same with `ack` set → `"✓ Nothing to report"`); `"dismissed alert falls back"`; `"an open warning does not override"` (severity warning → router verdict); `"another source's alert does not override"`.
- [ ] **Step 2:** `cd web && npx vitest run src/ui/hub/verdict.test.ts` → new tests FAIL.
- [ ] **Step 3:** Implement: at the top of `tileVerdict`, find the newest open critical event for the source and return `fromEvent` for it. Check `fromEvent`'s tone for critical maps to the `--crit-text` class used by `SourceTile` (brief §7); fix the mapping if not.
- [ ] **Step 4:** Tests PASS, plus `npx vitest run src/ui/hub`.
- [ ] **Step 5:** Commit `fix(P43): alarm tile keeps the open alert's verdict`.

### Task 4: P40 carried minors

**Files:**
- Modify: `web/src/styles.css` (lines ~148, 187, 193, 203–204, 298), `web/src/ui/alerts/alerts.css:13`, `web/src/ui/hub/rules/rules.css:44`, `web/index.html`, `web/src/ui/shell/Layout.tsx:64`, the crit-text test (find with `grep -rln "crit-text" web/src --include=*.test.ts`)
- Create: `web/public/favicon-32.png` (from `docs/design/mark-mono.svg` at `#a85b0c`, via `scripts/make-icons.py` extended with a `--favicon` output), `web/src/ui/shell/headTheme.test.ts`

**Interfaces:**
- Produces: inline script in `index.html` `<head>` before CSS: if `location.pathname === "/hub" || location.pathname.startsWith("/hub/")` set `document.documentElement.dataset.theme = "dark"` and `style.colorScheme = "dark"`. `useHubTheme` keeps owning removal on leaving.

- [ ] **Step 1: Failing tests:** `headTheme.test.ts` reads `web/index.html`, extracts the inline script, runs it in a jsdom `window` with `location.pathname` `/hub` (→ `data-theme="dark"`), `/hub/x` (dark), `/alerts` (unset). `tokens`/CSS test (add to the existing CSS test file): no `transition:` declaration in `web/src/**/*.css` names a property other than `opacity` or `transform`. Layout test: `main#main` has `tabIndex -1`. crit-text test extended to `fill:`, `stroke:` and `style={{ color: "var(--crit)" }}` patterns.
- [ ] **Step 2:** `cd web && npx vitest run src/ui/shell src/styles` (whichever files hold these tests) → FAIL.
- [ ] **Step 3: Implement.** Transitions: switch track colour change and button border/background changes become instant (remove from `transition`), keep `transform`; card hover lift stays on `transform`; for visible hover feedback on primary buttons use a `::after` overlay whose `opacity` transitions. Chips/`.action-flag`/`input.switch:checked`: `accent-color` and checked border use `--accent-line`; switch checked fill stays `--accent` only if the thumb contrast pair passes (add `accent/soft` UI pair to `contrast-pairs.json`; if < 3:1 use `--accent-line`). `<link rel="icon" href="/favicon-32.png" sizes="32x32" type="image/png">` after the SVG link. `tabIndex={-1}` on `<main>`.
- [ ] **Step 4:** Tests PASS; `node scripts/contrast-check.mjs docs/design/contrast-pairs.json` → 0 FAIL.
- [ ] **Step 5:** Commit `fix(P43): P40 minors - quiet transitions, no hub flash, skip target, favicon fallback`.

### Task 5: P41 carried minors

**Files:**
- Modify: `web/src/ui/hub/HybridStrip.tsx`, `web/src/ui/hub/hub.css`, `web/src/ui/hub/digest/DigestCard.tsx`, `web/src/ui/hub/SourceTile.tsx` (badge `title`), `web/src/ui/hub/where.ts` if titles live there, components using "Gemini Nano" (`HybridStrip.tsx:14-18`, `digest/DigestCard.tsx:13`, `rules/CustomEditor.tsx:178`, `rules/RuleTestPanel.tsx:71`)
- Test: `web/src/ui/hub/components.test.tsx`, `web/src/ui/hub/digest/DigestCard.test.tsx`

- [ ] **Step 1: Failing tests:** digest empty → `"Nothing happened while you were out."`; Ask placeholder is exactly `"Ask about your home, e.g. did anything happen in the kitchen today…"`; every rendered "Gemini Nano" text is inside an element with `translate="no"` (helper `<span translate="no">Gemini Nano</span>` exported as `NanoName` from `HybridStrip.tsx`); badge `title` equals the badge text ("On this laptop" / "Cloud confirmed" / "Heard in the cloud"); `HybridStrip` has no `fake` prop (type test via `// @ts-expect-error`).
- [ ] **Step 2:** Run `npx vitest run src/ui/hub` → FAIL.
- [ ] **Step 3: Implement**, plus CSS: Details link `min-height: 36px; display: inline-flex; align-items: center`; pools row `flex-wrap: wrap` and below 680 px the connecting line hides and pools stack 1-per-row; side column: digest body `max-height` with `overflow: auto` so the column fits 800 px tall with one tile (verify in Task 7 screenshot at 1280×800).
- [ ] **Step 4:** Tests PASS. Update existing tests asserting old strings.
- [ ] **Step 5:** Commit `fix(P43): P41 minors - copy, Nano name, badge titles, Details target, narrow pools, side column`.

### Task 6: P42 carried minors and `.sev`

**Files:**
- Modify: `web/src/ui/household/HouseholdScreen.tsx` (Remove ~205/216, Revoke ~261, input ~279), `web/src/ui/alerts/AlertDetail.tsx` (img ~216, backups name), `web/src/ui/alerts/Countdown.tsx:43`, `web/src/ui/alerts/alerts.css:22`, `web/src/ui/alerts/AlertsScreen.tsx` (row class), `web/src/styles.css:244`, `web/src/household/useHousehold.ts` (live)
- Create: `web/src/ui/household/useDeferredAction.ts`
- Test: `web/src/ui/household/HouseholdScreen.test.tsx`, `web/src/ui/household/useDeferredAction.test.ts`, `web/src/ui/alerts/*.test.tsx`

**Interfaces:**
- Produces: `useDeferredAction(delayMs = 8000): { pending: { id: string; label: string } | null; schedule(id: string, label: string, commit: () => Promise<void>): void; undo(): void }` — commits after `delayMs`, or at once on `visibilitychange` to hidden / `pagehide`, or when another action is scheduled; unmount commits.
- `useHousehold` becomes live: after `resolveHousehold`, subscribe with `onSnapshot(doc(db, "households/<id>"))` and update `household` on change (members, settings). Same `HouseholdState` type.

- [ ] **Step 1: Failing tests:** `useDeferredAction`: commits after 8000 ms (fake timers); `undo()` before → never commits; `document.visibilityState = "hidden"` + event → commits at once; scheduling a second commits the first. HouseholdScreen: clicking Remove shows `"Removed Dana. Undo"` (`role="status"`), `removeMember` not called until 8 s; Undo restores the row; Revoke same with `"Revoked the invite. Undo"`. Escalate input has `name="escalateAfterSec"`, `inputMode="numeric"`, `autoComplete="off"`. AlertDetail: snapshot `img` has `width` and `height` attributes (use the snapshot's natural ratio 16:9 → `width={1280} height={720}` with CSS `height: auto`); backup name shows `"your backup contact"` until profiles load (never a uid). Countdown: during `sending` and `to-you-sending` no interval is set (`vi.getTimerCount()` 0). AlertsScreen: an acknowledged warning row has no `sev-warning` class (class only while `!e.ack`). `.sev` no uppercase: CSS test that `styles.css` has no `text-transform: uppercase`. `useHousehold`: a fake `onSnapshot` emitting a changed `settings.escalateAfterSec` re-renders with the new value.
- [ ] **Step 2:** `npx vitest run src/ui/household src/ui/alerts src/household` → FAIL.
- [ ] **Step 3: Implement.** Remove `.rules-drawer .sev` override once the base rule is fixed.
- [ ] **Step 4:** Tests PASS.
- [ ] **Step 5:** Commit `fix(P43): P42 minors - undo, live household, stable snapshot, quiet countdown, no all-caps`.

### Task 7: Before screenshots and the first Pi critique

**Files:**
- Create: `docs/design/p43/before/*.png`, `docs/design/p43/critique-1.json`, `docs/design/p43/shoot.mjs` (the Playwright script, kept for the after pass)

- [ ] **Step 1:** Playwright per the P40 lessons in `docs/queue/knowledge-log.md` (playwright@1.57.0 in the scratchpad, `executablePath` chromium-1255, `web/.env.local` from the main checkout — if missing in this worktree, ask the owner to copy it with `!`), emulators + the P41/P42 fixture approach. Shots: `hub-empty`, `hub-live` (≥4 sources, one alarm, long name), `hub-rules-open`, `hub-details`, `hub-live-1280` (1280×800), `hub-reduced-motion`, `signin-{light,dark}`, `modes-{light,dark}`, `alert-detail-{light,dark}` (412×915), `alerts-feed-{light,dark}`, `node-{light,dark}`, `household-{light,dark}`, `join-{light,dark}`, `pair-qr` (P54). This runs right after Task 2 (on the current build, before Tasks 3–6 land in the screenshots is acceptable; spec §7.4 step 0).
- [ ] **Step 2:** `bash tools/mediagen/pi.sh critique docs/design/p43/before` (token pushed), then `pi.sh critique-fetch` when done → `docs/design/p43/critique-1.json`. If the call is refused by the deadline, note it and continue with the hand critique.
- [ ] **Step 3:** Commit `docs(P43): before screenshots and first Gemini critique`.

### Task 8: Audit, critique and polish fixes

**Files:**
- Create: `docs/design/p43/findings.md` (every finding: source [guidelines | Gemini | hand], screen, finding, status fixed/rejected, reason or commit)
- Modify: as findings require, under `web/src/ui`, `web/src/styles.css`
- Create: `web/src/ui/uiSounds.ts`, `web/src/ui/uiSounds.test.ts` (wired in Task 9)

**Interfaces:**
- Produces: `playUiSound(name: "seen-it" | "phone-joined" | "rule-saved"): void` and `useUiSoundsEnabled(): [boolean, (on: boolean) => void]` (localStorage key `hg.uiSounds`, default on). `playUiSound` is a no-op when disabled, when `sharedPlayer()` reports an alarm/siren/speech playing (add `SoundPlayer.isBusy(): boolean` if no such query exists), or when the route is `/hub` or the node screen. Plays `/sounds/ui/<name>.mp3` at volume 0.5.

- [ ] **Step 1:** `./scripts/install-design-skills.sh`. Run the `web-design-guidelines` skill over `web/src/ui` (every `.tsx` and `.css`) and record each finding in `findings.md`.
- [ ] **Step 2:** Hand pass: Impeccable `reference/critique.md` and `reference/polish.md` (and `delight.md` where it fits brief §1/§5) on the hub and alert-detail screenshots; record findings. Merge in `critique-1.json`; for each Gemini finding, confirm it in the screenshot/code or mark rejected with the reason.
- [ ] **Step 3:** Fix every accepted finding, test-first where it is behaviour (copy, ARIA, focus, state), CSS directly where it is visual; one commit per screen area (`fix(P43): <area> audit fixes`). Anything that would break a settled decision or hackathon rule is "rejected" with that reason. Redesign-sized suggestions are rejected as out of scope (spec §3).
- [ ] **Step 4: `uiSounds` (test-first):** tests for each no-op condition (disabled, busy, `/hub`, node) and the play path (fake `Audio`/player). Implement.
- [ ] **Step 5:** `cd web && npm test` → PASS. Commit `feat(P43): quiet UI sounds module`.

### Task 9: Pick assets, keep, wire in, amend the brief

**Files:**
- Create: `assets/generated/P43/*` (via `keep.py --item P43`), `web/src/ui/art/EmptyAlertsArt.tsx`, `EmptyEventsArt.tsx`, `JoinArt.tsx` (inline the kept SVG, `aria-hidden`, `stroke="currentColor"`), `web/public/art/first-screen.webp`, `web/public/art/empty-hub.webp`, `web/public/sounds/ui/{seen-it,phone-joined,rule-saved}.mp3`
- Modify: `web/src/ui/alerts/AlertsScreen.tsx` (empty state + sounds switch), `web/src/ui/hub/EventTimeline.tsx` (empty), `web/src/ui/household/JoinScreen.tsx`, sign-in + mode picker (shell) and hub empty state (illustration), AlertDetail "Seen it" handler, the phone-joined and rule-saved call sites (phone screens only), `docs/design/brief.md` §1, `web/public/sounds/LICENSES.md` (point to `assets/generated/P43/LICENSES.md` or list ffmpeg fallbacks)
- Test: the touched screens' tests

- [ ] **Step 1:** `pi.sh status` until done; `pi.sh fetch` (only small P43 files). Build a contact page in the scratchpad (each SVG on dark and light card in `--accent-line`, each image, an `<audio>` per sound) and open it for the owner. Ask (AskUserQuestion, multiSelect per kind) which to keep. Check each image for faces, text, screens, logos before showing.
- [ ] **Step 2:** `MEDIAGEN_PROMPTS=tools/mediagen/prompts-p43.json python3 tools/mediagen/keep.py --item P43 <picks>`; copy kept files to their `web/public` / component homes. A kind with no pick: sounds → build with ffmpeg the way `assets/build.sh` builds `chime.mp3` (not listed as generated); SVG/image → current art stays.
- [ ] **Step 3: Failing tests:** empty alerts feed renders the art (`svg[aria-hidden]`); timeline empty renders art; join card renders art; sign-in and empty hub render `img[alt=""]` with `src` `/art/…webp`, `loading="lazy"`, `width`/`height` set; Seen it calls `playUiSound("seen-it")`; the alerts screen shows a "UI sounds" switch bound to `useUiSoundsEnabled`; hub and node never call `playUiSound` (spy).
- [ ] **Step 4:** Implement. Illustrations sit behind or beside text with a `--bg` gradient scrim so text keeps AA (add the measured pair to `contrast-pairs.json` using the darkest/lightest pixel under text, or keep text off the image).
- [ ] **Step 5:** Brief §1: two dated lines from spec §7.2, only for kinds that shipped. Tests PASS; commit `feat(P43): generated art, illustrations and UI sounds`.

### Task 10: After screenshots, second critique, verify, deploy

- [ ] **Step 1:** `node docs/design/p43/shoot.mjs` → `docs/design/p43/after/`. Read each image; fix defects (back to Task 8 Step 3 style).
- [ ] **Step 2:** If before 2026-11-23 23:59 PT: `pi.sh critique docs/design/p43/after` → `critique-2.json`; verify and fix as Task 8. Otherwise log "second critique skipped: quota window closed".
- [ ] **Step 3:** `node scripts/contrast-check.mjs docs/design/contrast-pairs.json` → 0 FAIL; copy the light and dark numbers for the Log.
- [ ] **Step 4:** `cd web && npm test` and `npm run build` → PASS; `python3 -m unittest discover -s tools/mediagen -p 'test_*.py'` → PASS.
- [ ] **Step 5:** Deploy hosting to `hearthguard-2026` (`firebase deploy --only hosting --project hearthguard-2026`, the project's existing deploy command per `docs/firebase.md`); load the hosted `/` and `/hub` once and check the new assets load (200) and no console errors.
- [ ] **Step 6:** Commit `docs(P43): after screenshots, findings, contrast`. Then final whole-branch review by a fresh reviewer; fix or report; then `/pick done P43`.
