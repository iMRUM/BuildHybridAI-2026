# P43: Design audit and polish pass

Queue item: `docs/queue/items/P43-design-audit-and-polish-pass.md`. Date: 2026-11-22. Owner session: `/pick --turbo`.

## Chain instructions

- When the chain reaches `superpowers:finishing-a-development-branch`, run `/pick done P43` first, which closes the item and then finishes the branch.
- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of `superpowers:writing-plans`.

## 1. Intent

The Lamplight look (P40 shell, P41 hub, P42 phone screens) was built screen by screen. Before the demo video (P19) films it, one pass checks it whole: correctness (accessibility, states, focus, contrast) and taste (critique, polish, delight). The owner wants **everything fixed**, not triaged, and wants the free Sprint 2 quota project used for as much of the work as it can do, both AI tasks and generated assets. That work runs on the owner's 24/7 Raspberry Pi, not the laptop.

## 2. Goals

1. Run the Vercel `web-design-guidelines` audit over all of `web/src/ui` (including P54's new pairing-QR/sign-in-code UI, which no design review has seen) and **fix every finding**. "Logged as accepted" is only for a finding that cannot be fixed without breaking a settled decision or a hackathon rule, each with its reason in the item Log.
2. Fix every deferred minor carried from P40, P41 and P42 (§6).
3. Apply Impeccable `reference/critique.md` and `reference/polish.md` (and `delight.md` where it fits the brief) to the hub and the phone alert detail, with a second critic: Gemini on the quota reviewing screenshots (§7.4). Fix what survives verification.
4. Generate and wire in three kinds of asset on the quota, on the Pi (§7): SVG line art, raster illustrations, UI sounds.
5. Text contrast WCAG AA in light and dark, with numbers in the Log (`node scripts/contrast-check.mjs docs/design/contrast-pairs.json`, plus any pairs this item adds).
6. `cd web && npm test` and `npm run build` pass; the hosted build is deployed to `hearthguard-2026` for P19.

## 3. Non-goals

- No new layout direction. Lamplight ("Reading lamp", `docs/design/brief.md`) stands. Critique findings that amount to a redesign are logged, not built.
- No changes to detection, the router, rules engine semantics or the backend (`functions/`), except where a carried minor needs a UI-side read (e.g. live household data, §6).
- No light hub. The hub is always dark (owner, P39).
- No generated media for the video here (P51 did that).

## 4. Anti-goals (a failure even if it works)

- The hub stops monitoring, leaves `/hub`, or shows `alert()`/`confirm()` (P15).
- Anything looks like surveillance, or red appears on non-danger UI.
- More than one ambient animation on screen; anything animated that isn't awake.
- A generated asset with a face, readable text, a logo, a screen or a brand slips into the UI.
- A UI sound plays on the hub, competes with an alarm, or cannot be turned off.
- Any quota call after Mon 2026-11-23 23:59 PT without `--i-know-its-billed`; any call on the judged project for tooling.
- Pi address, user or key path committed (the repo goes public).

## 5. Constraints

- Hackathon rules: English UI; no unlicensed media, logos or fonts; no CDN fonts; no secrets/PII in the repo.
- Generated assets: canonical copies in `assets/generated/P43/` with `LICENSES.md` (Synthetic (generated), model, date, prompt) (queue README standing constraint).
- Quota project `fbailogic26vrt-3058`, free until Mon 2026-11-23 midnight PT. Generation and critique **start first** so they finish inside the window; code fixes run on the laptop meanwhile.
- Pi: SSH via `REVIEW_HOST`/`REVIEW_USER`/`REVIEW_KEY` env vars (never committed); raw outputs stay on the Pi under `~/hearthguard-media/tools/mediagen/.out` (the Pi's Drive timer uploads them); only kept files come to the laptop/repo. Laptop disk is tight.
- Motion per brief §5: response transitions on `opacity`/`transform` only, 150–200 ms; reduced-motion honoured.
- Touch targets ≥ 44 px on phone screens (alert buttons 52 px); ≥ 36 px hub controls (P41's floor; the Details link is raised to it).

## 6. Fix list carried in (all fixed in this item)

**P40:** colour/box-shadow transitions on buttons, switch and mode cards → opacity/transform only (state colour changes become instant or move to a pseudo-element's opacity); parchment flash before `Layout` mounts on `/hub` on a light-system laptop → inline `<head>` script sets `data-theme="dark"` + `color-scheme` when `location.pathname` starts with `/hub`; `<main id="main">` gets `tabIndex={-1}`; chips and `.action-flag` checkboxes stop using `--accent` (use `--accent-line` for outline/accent-color, which meets 3:1 in light); PNG favicon fallback (32 px, from the mono mark in `#a85b0c`) linked after the SVG; the crit-text test also covers `fill`, `stroke` and inline styles.

**P41:** side column spill at 1280×800 with one tile and a long digest (the digest card clamps/scrolls inside the column); hybrid pools overflow below ~680 px (pools wrap or stack); badge `title` text matches the current "On this laptop" / "Cloud confirmed" wording; Details link ≥ 36 px target; remove unused `fake` prop from `HybridStrip`; digest empty text says "while you were out"; Ask placeholder ends with "…"; `translate="no"` on "Gemini Nano"; **alarm tile bug**: `tileVerdict` must show the open alert's verdict (red, `--crit-text`) while a critical alert for that source is open (open = the existing `isOpenAlert` in `EventTimeline.tsx` and `severity === "critical"`, so tile and timeline highlight agree; my call), even if a newer router decision says "Nothing to report" (test-first).

**P42:** snapshot `<img>` gets `width`/`height` (or `aspect-ratio`) to stop layout shift; Household Remove/Revoke get an undo (an inline "Removed Dana. Undo" for about 8 s before the write commits; no `confirm()`; if the page is hidden or unloads (`visibilitychange`/`pagehide`) during the delay, the write commits at once, so a revoke is never silently lost; my call); escalate-after input gets `name`, `inputMode="numeric"` and `autocomplete="off"`; alert detail household data becomes a live listener (`onSnapshot`) instead of a one-time read; backup name shows a neutral placeholder until profiles load (no flicker of an id/"someone"); countdown timer stops ticking during "Sending…"; answered warning rows drop the `--warn` bar.

**Shared:** `.sev` no longer uppercase anywhere (brief §1 bans all-caps).

## 7. Quota work on the Pi

### 7.1 Approach

**Approaches considered:**
- **A. Extend `tools/mediagen` (chosen by the owner).** Add kinds `svg`, `image`, `sound` and a `critique` command. Reuses clipgen's Vertex client and deadline guard, `pi.sh run|token|status|fetch`, skip-existing, `keep.py`, and the Pi's Drive upload of `~/hearthguard-*/tools/*/.out`. Trade-off: the tool's scope widens from "video media" to "all generated media"; its README says so.
- **B. A new `tools/uigen`** importing mediagen. Cleaner separation, but duplicates the runner and keep logic under deadline pressure. Not chosen.

`keep.py` gains `--item P43` (default stays P51) so P43 files land in `assets/generated/P43/` with their own `LICENSES.md` and `prompts.json`.

### 7.2 Assets

| kind | model (env override; builder verifies the current Vertex model id) | what | lands in the app |
|---|---|---|---|
| `svg` | Gemini 2.5 Pro text (`MEDIAGEN_SVG_MODEL`) | Line-art SVGs **only where no art exists today** (owner, 2026-11-22): no alerts yet on the phone feed, no events in the timeline, the join card, and any other empty state the audit finds bare. The signed-off hand-drawn art stays: `shell/icons.tsx` mode icons, `node/NodeEmptyArt.tsx`, the hub kind icons. Prompt pins: single stroke colour `currentColor`, 1.5–2 px strokes, 24/64/160 viewBoxes, no text, no gradients, no external refs. | `web/src/ui/**/art/*.tsx` or `web/public/art/*.svg`; coloured with `--accent-line` |
| `image` | Gemini image model (`MEDIAGEN_IMAGE_MODEL`) | Painted illustrations: a lamplit room seen from the doorway at evening for the first screen (sign-in / mode picker), and a quiet lamp-on-a-table scene for the empty hub (owner: the empty hub gets the painting, not SVG). Walnut/amber palette, no people, faces, text, screens, logos, cameras. 2–3 seeds each. | WebP, ≤ 120 KB each, `loading="lazy"`, decorative (`alt=""`), dimmed so text over or beside it keeps AA |
| `sound` | Lyria (`MEDIAGEN_MUSIC_MODEL`) + ffmpeg trim/fade/normalise | UI sounds: "Seen it" (soft wooden chime), "phone joined" (two warm notes), "rule saved" (one low tick). Lyria makes a short instrumental per prompt; ffmpeg cuts 0.4–1.5 s with fades and normalises to about −24 LUFS, well below the alarm sounds. 3 seeds each. | `web/public/sounds/ui/*.mp3`, ≤ 30 KB each |

Every SVG passes a validator before review: parses as XML, no `<script>`, `<foreignObject>`, `href` to anything external, `<text>` or raster `<image>`; then `svgo`. Generated SVGs are listed in `LICENSES.md` like any other generated asset.

**Brief amendment (owner chose raster art and UI sounds, 2026-11-22).** `docs/design/brief.md` §1 gets two dated lines:
- Painted illustrations (generated, synthetic) are allowed on the first screen and the empty hub only: lamplit rooms, no people, no text, no screens, palette-matched. Line art remains drawn SVG everywhere else. Still no photos or stock imagery.
- Quiet UI sounds play on phone screens only (Seen it, phone joined, rule saved). Never on the hub, never louder than or overlapping an alarm, and off with one switch.

Sound rules: UI sounds play only on phone screens (alerts, alert detail, household, join). **Not on the node screen**: a node listens through its mic, so a chime could be heard as a detection (my call), never while an alarm/siren/spoken alert is playing, and respect a persisted "UI sounds" switch (on by default) shown on the phone alerts screen next to the existing settings. Builder's call: where exactly the switch sits.

### 7.3 Fallbacks (owner, 2026-11-22)

If a kind comes out unusable or the owner keeps none of it: a UI sound is built with ffmpeg the way `assets/build.sh` builds `chime.mp3` (not a generated asset, so it is not listed in `LICENSES.md`), and the sounds feature and switch stay; an SVG or illustration falls back to the current art (nothing added). The brief amendment lines are written only for what actually ships.

### 7.3b Review and keep

The owner picks the kept set. Fetch outputs (`pi.sh fetch` of just the P43 kinds, small files), put a contact page in the scratchpad (all SVGs on both themes, images, sound players) and ask the owner which to keep. Unpicked files stay only on the Pi.

### 7.4 Critique on the quota

0. Timing (my call): the first critique runs **early**, on today's build, in parallel with the asset batch, so it lands inside the quota window; findings already on the fix list are ignored. The second pass (step 4) runs only if the window still allows; otherwise the hand critique covers it.
1. On the laptop, Playwright (the project's existing Playwright MCP / script approach from P41–P42) screenshots every screen and state against the emulators + fixture data: hub (empty, live with 5 sources, alarm, rules drawer, details, reduced motion, 1280×800, 1920×1080), phone alert detail (light/dark, Pixel 7a size 412×915), alerts feed, node, household, join, sign-in, mode picker. Saved to `docs/design/p43/before/`.
2. `mediagen critique` runs on the Pi: for each screenshot, Gemini 2.5 Pro (`MEDIAGEN_CRITIQUE_MODEL`) gets the image, `docs/design/brief.md`, and Impeccable's `critique.md` + `polish.md` text, and returns JSON findings `{screen, area, finding, severity, brief_section, suggestion}`. Results come back as `docs/design/p43/critique.json`.
3. I run the same checklists by hand. A finding is fixed only when it is confirmed in the code or the screenshot and fits the brief; others go in the Log with why they were rejected.
4. After fixes and asset wiring, `docs/design/p43/after/` screenshots and one more critique pass on the hub and phone alert. The Pixel 7a check is done by the owner on the deployed build.

## 8. Order of work

1. Install design skills (`./scripts/install-design-skills.sh`). Add the mediagen kinds (test-first, offline fake-curl tests like P51). Start the Pi asset batch at once. Take the "before" screenshots and start the first Pi critique right after (§7.4 step 0).
2. Meanwhile, on the laptop: the alarm-tile bug (test-first), then the §6 fix list, then the `web-design-guidelines` audit and its fixes.
3. Verify the Pi critique's findings and fix the ones that hold.
4. Owner picks assets → `keep.py --item P43` → wire them in (+ brief amendment, sound switch).
5. After screenshots + second critique; contrast check; tests; build; deploy to `hearthguard-2026` (`hosted:firebase`, hosting only unless rules changed).

If the quota window closes before step 3/4's calls finish, the remaining calls are not run (no billed calls); the hand critique still covers Goal 3.

## 9. Left to the builder

- Exact Vertex model ids (check current docs before the batch); prompt wording beyond the pins above.
- How each audit finding is fixed, within the brief.
- Where the UI-sounds switch sits on the phone alerts screen.
- Whether SVG art lives as React components or `public/` files.

## 10. Done when (from the item)

- `web-design-guidelines` audit of `web/src/ui` run; every finding fixed or logged with a reason.
- Impeccable critique and polish applied to the hub and the phone alert (hand + Gemini critic).
- WCAG AA text contrast in light and dark, numbers in the Log.
- `cd web && npm test` and `npm run build` pass; hosted build deployed for P19.
- Kept assets in `assets/generated/P43/` with `LICENSES.md`; brief §1 amended.
