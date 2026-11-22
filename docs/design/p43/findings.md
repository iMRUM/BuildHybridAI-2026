# P43 audit and critique findings

Every finding from the P43 pass, where it came from, and what happened to it. Sources: **guidelines** =
Vercel `web-design-guidelines` (`.claude/skills/web-design-guidelines/references/command.md`, pinned
`434b7f9`) over `web/src/ui` and `web/src/styles.css`; **carried** = deferred minors from the P40/P41/P42
reviews; **Gemini** = `tools/mediagen/critique.py` on the quota (verified by hand before acting);
**hand** = Impeccable `critique.md` / `polish.md` read against the screenshots.

Status: **fixed** (with the commit) or **rejected** (with the reason). Nothing is left open.

## Carried from P40–P42

| # | finding | status |
|---|---|---|
| C1 | Alarm tile can read "✓ Nothing to report" while its critical alert is open (`tileVerdict` order) | fixed `55dc859` |
| C2 | Colour/border/box-shadow transitions on buttons, switch, mode cards (brief §5: opacity/transform only) | fixed `b95d562` (colour changes instant) |
| C3 | Parchment flash before `Layout` mounts on `/hub` on a light-system laptop | fixed `b95d562` (inline `<head>` script) |
| C4 | `<main id="main">` not focusable for the skip link | fixed `b95d562` |
| C5 | Chips, `.action-flag` and the switch use `--accent` (≈2:1 on parchment) | fixed `b95d562` (`--accent-line`) |
| C6 | No PNG favicon fallback | fixed `b95d562` (`favicon-32.png`) |
| C7 | crit-text test misses fill/stroke/inline styles | fixed `b95d562` |
| C8 | Side column spills ~36 px at 1280×800 with one tile and a long digest | fixed `3f0bb01` (digest scrolls inside) |
| C9 | Path-of-light pools overflow below ~680 px | fixed `3f0bb01` (pools stack, lines hide) |
| C10 | Badge `title` repeats old wording | rejected: already fixed by P66 (plain-sentence titles in `where.ts`) |
| C11 | Details link < 36 px | fixed `3f0bb01` |
| C12 | Unused `fake` prop on `HybridStrip` | fixed `3f0bb01` |
| C13 | Digest empty text says "while you were away" | fixed `3f0bb01` ("while you were out") |
| C14 | Ask placeholder lacks "…" | fixed `3f0bb01` |
| C15 | "Gemini Nano" can be machine-translated | fixed `3f0bb01` (`translate="no"` on the phrase) |
| C16 | Snapshot `<img>` has no width/height | fixed `0bec468` |
| C17 | Household Remove/Revoke act at once, no undo | fixed `0bec468` (8 s inline Undo; commits at once on hide/close) |
| C18 | Escalate-after input lacks name/inputmode | fixed `0bec468` |
| C19 | Alert detail reads the household once | fixed `0bec468` (`useHousehold` is live for every screen) |
| C20 | Backup name flickers before profiles load | fixed `0bec468` (box waits for the first profiles answer) |
| C21 | Countdown timer ticks during "Sending…" | fixed `0bec468` |
| C22 | Answered warning rows keep the `--warn` bar | fixed `0bec468` |
| C23 | `.sev` uppercase outside the rules drawer (brief §1) | fixed `0bec468` |

## web-design-guidelines audit

| # | rule | finding | status |
|---|---|---|---|
| G1 | Navigation & State: unsaved changes | Closing the rules drawer, Back, Escape or the hub bar's Rules button dropped an edited rule without asking | fixed `5e61058` (inline "Discard your changes?"; no `confirm()`) |
| G2 | Forms: `name` + `autocomplete` | 22 text fields and selects lacked a `name` and/or `autoComplete` (Add source, Sounds, Test actions, Ask, Actions picker, rule editors, rule test) | fixed `26b18f4` (`autoComplete="off"`: none is a login field) |
| G3 | Forms: correct `type` / `inputmode` | Video URL and go2rtc address were plain text; cooldowns lacked `inputMode` | fixed `26b18f4` (`type="url"`, `inputMode="numeric"`) |
| G4 | Forms: spellcheck on codes | Stream name and URLs were spell-checked | fixed `26b18f4` (`spellCheck={false}`) |
| G5 | Forms: placeholders end with "…" | 7 placeholders | fixed `26b18f4` |
| G6 | Locale: `Intl.DateTimeFormat` | `eventTime` built HH:MM from `getHours()` | fixed `26b18f4` (Intl, `hourCycle: "h23"`) |
| G7 | Accessibility: images need dimensions | Snapshot `<img>` | fixed with C16 |
| G8 | Destructive actions need undo/confirm | Remove member, revoke invite | fixed with C17; Remove source and Delete rule already confirm inline |
| G9 | Content & Copy: Title Case for headings/buttons | Headings and buttons are sentence case | rejected: brief §1 ("sentence case, plain verbs") is the project's settled style |
| G10 | Focus: `outline: none` | Text inputs on `:focus` (`styles.css`) | rejected: the border turns `--accent-line` as the focus replacement, and text fields should show focus on click too |
| G11 | Focus: `outline: none` | Rules drawer heading `:focus` | rejected: a programmatic focus target (`tabIndex=-1`) for screen readers, not an interactive control |
| G12 | Focus: `outline: none` | `#main:focus` | rejected: the skip-link target; the jump is the feedback (added in C4) |
| G13 | Navigation & State: URL reflects state | Rules drawer and panels are not in the URL | rejected: the hub must never navigate while monitoring (P15 anti-goal); the drawer is transient |
| G14 | Safe areas | No `env(safe-area-inset-*)` | rejected: the app does not use `viewport-fit=cover`, so the browser insets content itself |
| G15 | Locale: list formatting | "Dana, Sam and Ana" built by hand in `escalation.ts` | rejected: the rule covers dates and numbers; English-only UI (hackathon rule) |

## Hand critique (Impeccable `critique.md` + `polish.md`, screenshots in `before/`)

| # | screen | finding | status |
|---|---|---|---|
| H1 | Mode picker, phone | The first-screen picture pushes the three mode cards below the fold on a 412×915 phone | fixed `0100074` (picture only from 700 px wide; sign-in keeps it) |
| H2 | Alerts, phone | The new "UI sounds" switch sat above "Enable alerts", louder than the feed itself | fixed `0100074` (moved to a footer under the feed) |
| H3 | Empty states | Art centred while its title and hint are left-aligned | fixed `0100074` (art aligns with the text) |
| H5 | Rules drawer (hub) | With the all-caps rule gone, severities read as lowercase codes ("critical") | fixed `0100074` ("Critical", "Warning", "Info") |
| H8 | Hub, Ask | The placeholder is cut off mid-word in the 30rem side column | fixed `0100074` (shorter example question) |
| H9 | Hub, empty | A wide empty camera column | rejected: it is the first-run state; the painted lamp, the copy and the "Add a camera" button fill it, and the video shows a live hub |
| H10 | Alert detail | "Snapshot uploading…" / "Clip uploading…" on a seeded event that never gets media | rejected: correct for a real event (the hub uploads after the push); the seed has no hub behind it |
| — | Contrast | `node scripts/contrast-check.mjs docs/design/contrast-pairs.json` → 57 PASS / 0 FAIL, including 8 new P43 pairs (line art, switch track, labels) | — |

## Checked and passing (guidelines)

icon buttons labelled; no `div onClick`; no `autoFocus`; no `transition: all`; no `...`; `touch-action`, tap highlight, `overscroll-behavior: contain` on drawer and timeline, `content-visibility` on long event lists, `color-scheme`, `theme-color`, balanced headings, `tabular-nums`, font preload with `swap`, `role="status"`/`alert` on async updates (26 sites), one `h1` per screen.
