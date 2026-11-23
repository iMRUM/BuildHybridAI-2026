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

## Gemini critique (`critique-1.json`, gemini-3.8-flash, 96 findings)

Every finding was checked against the screenshot and the code before acting. 35 fixed, 61 rejected with the reason.

| # | sev | screen | finding (shortened) | status |
|---|---|---|---|---|
| R0 | high | alert-detail-dark | The snapshot media container is entirely absent; in its place are two raw text strings ('Snapshot uploading… | rejected: a seeded event with no hub behind it; real events get their snapshot after the push (H10) |
| R1 | medium | alert-detail-dark | Global desktop/hub controls ('Guest', 'Switch mode', 'Sign out') are shown at the top of a critical emergen… | rejected: one header on every screen; Switch mode is a link and Sign out a button on purpose |
| R2 | medium | alert-detail-dark | The 'Snapshot uploading...' and 'Clip uploading...' strings float as loose body text between the alert bann… | rejected: a seeded event with no hub behind it; real events get their snapshot after the push (H10) |
| R3 | low | alert-detail-dark | 'All alerts' is rendered with default browser-style text-decoration underline rather than an intentional ba… | rejected: measured on the 2× screenshot, it is ≥ 44 px (Enable alerts 50 px, back link 44 px, join button 48 px) |
| R4 | high | alert-detail-light | Media loading status is rendered as bare text lines ('Snapshot uploading...', 'Clip uploading...') without … | rejected: a seeded event with no hub behind it; real events get their snapshot after the push (H10) |
| R5 | medium | alert-detail-light | The header renders the two-colour amber/flame mark intended for dark backgrounds instead of 'mark-mono.svg'… | rejected: not so in the code or screenshot (light header uses mark-mono in --accent-line) |
| R6 | medium | alert-detail-light | The verdict text ('On-device: match 91% · Cloud: confirmed 93%') does not use the required teal for on-devi… | rejected: settled by the design brief §7 (verdict line in --muted) |
| R7 | medium | alert-detail-light | 'All alerts' is rendered as an unpadded text link, falling well below the 44 px touch target requirement on… | rejected: measured on the 2× screenshot, it is ≥ 44 px (Enable alerts 50 px, back link 44 px, join button 48 px) |
| R8 | low | alert-detail-light | Hub mode controls ('Guest', 'Switch mode', 'Sign out') sit prominently above the critical alert block, weak… | rejected: one header on every screen; Switch mode is a link and Sign out a button on purpose |
| R9 | high | alerts-empty-dark | The 'Enable alerts' button height is approximately 36px, failing the required minimum touch target size of … | rejected: measured on the 2× screenshot, it is ≥ 44 px (Enable alerts 50 px, back link 44 px, join button 48 px) |
| R10 | medium | alerts-empty-dark | The empty state card uses a dashed outline that resembles a file dropzone or wireframe placeholder rather t… | fixed `a2727b3` (solid card) |
| R11 | medium | alerts-empty-dark | 'Switch mode' is rendered as an underlined raw text link immediately adjacent to the bordered 'Sign out' bu… | fixed `a2727b3` (44 px phone targets) |
| R12 | low | alerts-empty-dark | The empty state heading 'No alerts yet.' has a trailing period, which conflicts with standard heading punct… | rejected: every empty-state title is a full sentence (P15 copy style) |
| R13 | low | alerts-empty-dark | The 'UI sounds' switch is small (~22px) and positioned very close to the 'Alerts' title, risking missed tap… | fixed `0100074` (moved to a footer) |
| R14 | high | alerts-empty-light | The primary 'Enable alerts' button is approximately 36 px tall, failing the phone touch target requirement … | rejected: measured on the 2× screenshot, it is ≥ 44 px (Enable alerts 50 px, back link 44 px, join button 48 px) |
| R15 | medium | alerts-empty-light | The header uses the two-colour dark-background mark instead of mark-mono.svg rendered in --accent-line for … | rejected: not so in the code or screenshot |
| R16 | medium | alerts-empty-light | The dashed border around the 'No alerts yet' card evokes a generic file-upload dropzone rather than a calm,… | fixed `a2727b3` |
| R17 | low | alerts-empty-light | 'Switch mode' is styled as an underlined hyperlink while 'Sign out' is a boxed pill button, creating visual… | rejected: one header on every screen; Switch mode is a link and Sign out a button on purpose |
| R18 | medium | alerts-feed-dark | Room name 'Kitchen' is rendered in Atkinson Hyperlegible Next (sans-serif) instead of Literata serif. | rejected: settled by the design brief §1 (Literata is for room names on camera tiles, not feed meta) |
| R19 | low | alerts-feed-dark | Badge copy reads 'On the laptop' rather than the canonical 'On this laptop'. | rejected: on the phone it is "the laptop", not "this laptop" (P42 wording) |
| R20 | medium | alerts-feed-dark | Non-critical alert card is styled with a prominent amber border, violating the 'calm by default' rule and c… | rejected: the amber bar marks an unanswered warning (P42); answered rows drop it |
| R21 | medium | alerts-feed-dark | The red critical border outline is unevenly rendered, appearing strong on the left and bottom-left but vani… | fixed `a2727b3` (inset bar follows the corner) |
| R22 | medium | alerts-feed-dark | 'Sign out' button and 'Switch mode' link have an optical touch target height well below 44 px on a mobile s… | fixed `a2727b3` |
| R23 | high | alerts-feed-light | Both alert cards feature an offset left border stripe with mismatched curvature that creates an awkward dou… | fixed `a2727b3` (inset bar follows the corner) |
| R24 | medium | alerts-feed-light | The provenance badges use transparent/white backgrounds with outlines instead of the specified badge fills … | rejected: not so in the code or screenshot (badges have --device-bg / --cloud-bg fills) |
| R25 | medium | alerts-feed-light | The room name 'Kitchen' is set in sans-serif directly inline after the alert title with only a space separa… | rejected: settled by the design brief §1 |
| R26 | medium | alerts-feed-light | The 'Enable alerts' button height is approximately 36 px, failing the mobile touch target minimum of at lea… | rejected: measured on the 2× screenshot, it is ≥ 44 px (Enable alerts 50 px, back link 44 px, join button 48 px) |
| R27 | low | alerts-feed-light | The user row shows misaligned items with an unstyled default browser underline on 'Switch mode' and inconsi… | rejected: one header on every screen; Switch mode is a link and Sign out a button on purpose |
| R28 | high | household-dark | The screen consists of an unstyled empty void with no household content, no list of members or devices, and… | fixed `a2727b3` (heading and hint) |
| R29 | medium | household-dark | The 'Sign in with Google to add a backup contact' box uses a generic dashed/dotted border reminiscent of a … | fixed `a2727b3` |
| R30 | medium | household-dark | 'Switch mode' appears as an underlined text link immediately next to 'Sign out' as a bordered button, creat… | fixed `a2727b3` |
| R31 | low | household-dark | There is no page title identifying the view as 'Household'; the screen transitions directly from the global… | fixed `a2727b3` |
| R32 | high | household-light | The screen lacks a screen title (such as 'Household') in Literata, leaving no context for what this view re… | fixed `a2727b3` |
| R33 | high | household-light | The touch targets for 'Switch mode' and 'Sign out' are visually under 44 px in height, failing mobile touch… | fixed `a2727b3` |
| R34 | medium | household-light | The callout box uses a dashed border without an actionable button, resembling a file dropzone or wireframe … | fixed `a2727b3` |
| R35 | medium | household-light | The view is overwhelmingly blank below the callout card, missing the required drawn SVG empty state and exp… | fixed `a2727b3` (hint added) |
| R36 | low | household-light | The default browser text-underline on 'Switch mode' looks like a generic web link rather than a styled app … | rejected: one header on every screen; Switch mode is a link and Sign out a button on purpose |
| R37 | low | household-light | Showing a 'Sign out' action for a user identified as 'Guest' is contradictory since guest sessions are not … | rejected: a guest is a real anonymous session; "Sign out" ends it, same verb everywhere |
| R38 | high | hub-add-camera | The video file selector renders as an unstyled native browser input ('Choose file No file chosen') with def… | fixed `a2727b3` (styled file button) |
| R39 | high | hub-add-camera | The source configuration form floats directly on the page background without a card panel, creating an unan… | rejected: not so in the code or screenshot (the form is inside a card) |
| R40 | medium | hub-add-camera | Mutually exclusive input mechanisms (webcam/mic, video file, video URL, go2rtc RTSP) are presented all at o… | rejected: a redesign, out of P43 scope (spec §3) |
| R41 | medium | hub-add-camera | The 'Has audio' checkbox is rendered as an oversized solid amber square with a harsh black checkmark, visua… | fixed `a2727b3` (native-size checkbox) |
| R42 | low | hub-add-camera | Placeholder text inside the question field is abruptly clipped ('...did anything happen in th') by the adja… | fixed `0100074` (shorter placeholder, H8) |
| R43 | low | hub-add-camera | The 'Fake data' pill uses a bright yellow warning fill next to 'Gemini Nano ready', drawing disproportionat… | rejected: "Fake data" exists only in dev builds with ?fakeRouter |
| R44 | high | hub-empty-1280 | 'Sound off' uses a red circular badge for an unmuted/muted audio toggle, violating the rule that red is str… | fixed `a2727b3` (drawn speaker icon) |
| R45 | medium | hub-empty-1280 | 'No cameras or mics yet.' is set in Atkinson Hyperlegible sans-serif rather than the serif heading typeface. | rejected: the empty-state title is body text, not a heading (P15) |
| R46 | medium | hub-empty-1280 | The placeholder text 'Ask about your home, e.g. did anything happen in th' is clipped mid-word by the input… | fixed `0100074` (H8) |
| R47 | low | hub-empty-1280 | The connector line between cloud confirmations and frames left the home is rendered as a dashed line rather… | rejected: settled by the design brief §6 (the line thins as fewer frames leave) |
| R48 | low | hub-empty-1280 | Inconsistent control patterns in top right: 'Switch mode' is styled as an underlined hyperlink while 'Sign … | rejected: one header on every screen; Switch mode is a link and Sign out a button on purpose |
| R49 | low | hub-empty-1280 | 'Fake data' appears as a high-contrast filled pill among primary system status badges, looking like an unpo… | rejected: "Fake data" exists only in dev builds with ?fakeRouter |
| R50 | high | hub-empty | The 'Sound off' badge uses red for its icon, violating the strict rule reserving red exclusively for danger… | fixed `a2727b3` (drawn speaker icon) |
| R51 | medium | hub-empty | The large hybrid count metrics ('0') are set in sans-serif Atkinson Hyperlegible Next instead of Literata. | rejected: not so in the code or screenshot (counts are Literata) |
| R52 | medium | hub-empty | The empty state content (illustration, message, and button) is awkwardly constrained to the top-left corner… | rejected: first-run state (H9) |
| R53 | medium | hub-empty | The placeholder text in the 'Ask about your home' input field is truncated mid-word ('did anything happen i… | fixed `0100074` (H8) |
| R54 | low | hub-empty | The secondary timestamp and event count ('Since Sat 20:32 · 0 events') are crammed directly beside the sect… | rejected: the meta wraps under the title when space is short; it reads fine |
| R55 | high | hub-rules-open | The hybrid strip is clipped on the right by the Rules drawer; the label 'frames left the home' is truncated… | rejected: the drawer overlays the hub by design so monitoring keeps running (P15) |
| R56 | medium | hub-rules-open | A 'Sound on' toggle button appears in the hub toolbar, conflicting with the brief's explicit requirement th… | rejected: not so in the code or screenshot (it is the tab's audio state, not a UI sound) |
| R57 | medium | hub-rules-open | Severity tags ('critical', 'warning') are concatenated directly onto rule titles as raw text without visual… | fixed `0100074` (sentence-case severity, H5) |
| R58 | medium | hub-rules-open | The sensor and escalation summary text under rule titles (e.g. 'looks · on-device...', 'push · siren · esca… | rejected: --muted on --card passes AA (7.10:1) |
| R59 | low | hub-rules-open | The section headings 'Built-in' and 'Your rules' are set in sans-serif (Atkinson Hyperlegible Next) instead… | fixed `a2727b3` (serif section headings) |
| R60 | low | hub-rules-open | The drawer close button ('x') and row 'Edit' buttons are visually cramped (under 32 px), creating poor clic… | rejected: hub controls meet the 36 px desktop floor (P41) |
| R61 | high | join-dark | Contradictory authentication state: the header shows 'Guest' with a 'Sign out' button, while the central ca… | fixed `a2727b3` (heading and copy; "Sign out" kept, see #37) |
| R62 | medium | join-dark | The card lacks a clear screen heading in Literata 600; 'Sign in with Google to accept' is rendered in plain… | fixed `a2727b3` |
| R63 | medium | join-dark | Incomplete context in copy: 'Sign in with Google to accept' does not explain what household or invitation i… | fixed `a2727b3` |
| R64 | medium | join-dark | The primary 'Sign in' button height and tap area appear under the required 44 px minimum touch target for m… | rejected: measured on the 2× screenshot, it is ≥ 44 px (Enable alerts 50 px, back link 44 px, join button 48 px) |
| R65 | low | join-dark | Severe vertical imbalance: the join card is clustered tightly into the upper third of the screen, leaving o… | rejected: phone screens are content-first and scroll; empty space below short content is expected |
| R66 | high | join-light | The screen lacks a Literata heading explaining what is happening or what household is being joined; 'Sign i… | fixed `a2727b3` |
| R67 | medium | join-light | The primary 'Sign in' button is compact and appears under 44 px in height, failing mobile touch target stan… | rejected: measured on the 2× screenshot, it is ≥ 44 px (Enable alerts 50 px, back link 44 px, join button 48 px) |
| R68 | medium | join-light | The subheader displays 'Guest' with a 'Sign out' button while the card below prompts 'Sign in with Google',… | rejected: a guest is a real anonymous session; "Sign out" ends it, same verb everywhere |
| R69 | low | join-light | 'Switch mode' is rendered as a plain underlined text link beside an outlined 'Sign out' button, lacking vis… | rejected: one header on every screen; Switch mode is a link and Sign out a button on purpose |
| R70 | low | join-light | The card duplicates the lantern mark already present in the app header directly above it. | rejected: settled by the design brief §8 (the mark heads the join card) |
| R71 | low | join-light | The single small card is cramped at the top of the mobile viewport, leaving roughly three-quarters of the s… | rejected: phone screens are content-first and scroll; empty space below short content is expected |
| R72 | medium | modes-dark | 'Switch mode' is rendered as an active link in the top bar while the user is already on the mode selection … | fixed `a2727b3` (Switch mode hidden on the mode picker) |
| R73 | medium | modes-dark | The mode picker is missing the demo action at the bottom specified in the brief. | rejected: the demo button and footer line arrive with P14 (owner, P40) |
| R74 | low | modes-dark | The lantern mark is duplicated in close proximity: once at ~32 px in the top header and again at 64 px dire… | rejected: settled by the design brief §8 (mark at 64 px on the first screen) |
| R75 | low | modes-dark | The 'Hub' card displays an amber focus/selected border (--accent-line) while the other cards remain unselec… | rejected: the amber edge marks the mode last used on this device (P40) |
| R76 | high | modes-light | The demo button is missing below the mode selection cards. | rejected: the demo button and footer line arrive with P14 (owner, P40) |
| R77 | medium | modes-light | The 'Switch mode' link appears in the header while currently on the mode selection screen, creating a redun… | fixed `a2727b3` (Switch mode hidden on the mode picker) |
| R78 | medium | modes-light | The lantern mark is duplicated: it appears once in the top navigation header and again directly below the i… | rejected: settled by the design brief §8 |
| R79 | low | modes-light | The secondary header row mixes an unstyled text label ('Guest'), an underlined hyperlink ('Switch mode'), a… | rejected: one header on every screen; Switch mode is a link and Sign out a button on purpose |
| R80 | medium | node-dark | "Switch mode" and "Sign out" have cramped spacing and insufficient touch target height (< 44 px) on this ph… | fixed `a2727b3` |
| R81 | medium | node-dark | The instruction container uses a dashed outline and transparent background, resembling a generic file-dropz… | fixed `a2727b3` |
| R82 | low | node-dark | "Guest" sits on a secondary row below the brand title on the far left without contextual styling, creating … | rejected: one header on every screen; Switch mode is a link and Sign out a button on purpose |
| R83 | low | node-dark | All content is clustered in the upper third of the screen, leaving over half of the viewport as dead, unanc… | rejected: phone screens are content-first and scroll; empty space below short content is expected |
| R84 | high | node-light | 'Switch mode' and 'Sign out' have touch targets measuring around 28–32 px in height, failing the minimum 44… | fixed `a2727b3` |
| R85 | medium | node-light | The instruction container uses a dashed border, making it resemble a file upload dropzone or wireframe plac… | fixed `a2727b3` |
| R86 | medium | node-light | The screen describes scanning a QR code with the phone's camera but provides no in-app scanner button, manu… | rejected: the phone's own camera app scans the QR (P11) |
| R87 | low | node-light | The header breaks into two loose rows with 'Guest' misaligned under the brand title and actions pushed righ… | rejected: one header on every screen; Switch mode is a link and Sign out a button on purpose |
| R88 | medium | signin-dark | The image is rendered as a photorealistic, wide-angle interior shot down an empty hallway, which resembles … | rejected: the owner picked this illustration on 2026-11-22 (painterly, no people, no screens) |
| R89 | medium | signin-dark | All screen content is bunched into the upper 60% of the viewport, leaving a large dead zone of empty backgr… | rejected: phone screens are content-first and scroll; empty space below short content is expected |
| R90 | low | signin-dark | The lantern mark is stacked loosely above 'Hearthguard' rather than integrated as specified in the brief (2… | rejected: settled by the design brief §4/§8 |
| R91 | low | signin-dark | Visual alignment lacks a clear axis: the hero art has a strong central perspective, the brand icon and body… | rejected: phone screens are content-first and scroll; empty space below short content is expected |
| R92 | medium | signin-light | The illustration, brand mark, headings, and authentication buttons are compressed into the top half of the … | rejected: phone screens are content-first and scroll; empty space below short content is expected |
| R93 | low | signin-light | The lantern mark is placed above 'Hearthguard' in a loose left-aligned stack rather than beside the product… | rejected: settled by the design brief §4/§8 |
| R94 | medium | signin-light | The 'Continue as guest' button has a very faint outline and near-identical fill against the parchment backg… | fixed `a2727b3` (stronger edge on the guest button) |
| R95 | low | signin-light | The subtitle omits the signature privacy reassurance recommended for the first screen, describing only surv… | rejected: the demo button and footer line arrive with P14 (owner, P40) |

## Gemini critique, pass 2 (`critique-2.json`, after screenshots of the hub and the phone alert, 38 findings)

Mostly repeats of pass 1. 4 fixed, 34 rejected with the reason.

| # | sev | screen | finding (shortened) | status |
|---|---|---|---|---|
| S0 | high | alert-detail-dark | The screen includes desktop hub session controls ('Guest', 'Switch mode', 'Sign out') and a bare underlined… | rejected: one header on every screen (see pass 1) |
| S1 | high | alert-detail-dark | The metadata ('Kitchen · 7:19') and description text inside the red banner are rendered in semi-transparent… | rejected: the red block text is --crit-fg, no transparency (5.59:1) |
| S2 | high | alert-detail-dark | 'Snapshot uploading...' and 'Clip uploading...' are displayed as raw text strings without an image containe… | rejected: seeded event (H10); wording made calmer, see #4 |
| S3 | medium | alert-detail-dark | The 'Add one' action inside the escalation card is an inline text link with an inadequate touch target (und… | rejected: "Add one" is a 44 px target since P42 |
| S4 | low | alert-detail-dark | 'Snapshot uploading...' and 'Clip uploading...' read as technical debug status strings rather than calm, hu… | fixed (pass 2 commit) ("The picture is on its way…") |
| S5 | high | alert-detail-light | The snapshot is rendered as bare technical status text ('Snapshot uploading...', 'Clip uploading...') direc… | rejected: seeded event (H10) |
| S6 | medium | alert-detail-light | 'All alerts' is rendered as a plain text link placed awkwardly above the full-width alert banner, with a to… | rejected: the back link is 44 px tall |
| S7 | medium | alert-detail-light | Desktop hub session controls ('Guest', 'Switch mode', 'Sign out') are shown at the top of a phone alert scr… | rejected: one header on every screen (see pass 1) |
| S8 | low | alert-detail-light | Separate text strings ('Snapshot uploading...', 'Clip uploading...') expose raw technical upload operations… | fixed (pass 2 commit) |
| S9 | medium | alerts-feed-dark | The badge text reads 'On the laptop' instead of the established terminology 'On this laptop'. | rejected: "the laptop" on the phone (P42) |
| S10 | medium | alerts-feed-dark | The non-critical alert card has a bright amber border, which elevates a routine pet event into high urgency… | rejected: unanswered-warning bar (P42) |
| S11 | medium | alerts-feed-dark | Card titles ('Unattended fire', 'Cat on the counter') and room names ('Kitchen') are rendered in Atkinson H… | rejected: brief §1 (Literata for headings and tile room names) |
| S12 | low | alerts-feed-dark | The room name 'Kitchen' immediately follows the title with only an unstyled space, causing it to read as ru… | rejected: title and room are separate spans with a gap |
| S13 | low | alerts-feed-dark | 'Switch mode' is styled as an underlined text link while 'Sign out' is an outlined pill button, creating mi… | rejected: one header on every screen (see pass 1) |
| S14 | low | alerts-feed-dark | The switch control is placed to the left of the 'UI sounds' label rather than following standard mobile lay… | rejected: switch-then-label is the app's control pattern |
| S15 | high | alerts-feed-light | Alert titles ('Unattended fire', 'Cat on the counter') and room names ('Kitchen') are rendered in Atkinson … | rejected: brief §1 |
| S16 | high | alerts-feed-light | 'Switch mode' is rendered as a tight text link with a touch target height well below the mandatory 44 px mi… | rejected: 44 px phone targets since `a2727b3` |
| S17 | medium | alerts-feed-light | The verdict badge reads 'On the laptop' instead of the required copy 'On this laptop'. | rejected: P42 wording |
| S18 | medium | alerts-feed-light | Cards 2 and 3 display irregular, asymmetric borders/drop shadows (Card 2 has a red top/left border with dar… | rejected: not so at full size (inset bar follows the corner) |
| S19 | medium | alerts-feed-light | The 'Cloud confirmed' and 'On the laptop' badges have white fills with colored outlines that resemble click… | rejected: badges have --device-bg / --cloud-bg fills |
| S20 | high | hub-add-camera | The camera addition inputs float directly on the dark background without a card container or section header… | rejected: the form is inside a card |
| S21 | high | hub-add-camera | Multiple input mechanisms ('Scan devices', 'or a video file', 'or a video URL', 'or an RTSP camera via go2r… | rejected: redesign, out of scope |
| S22 | medium | hub-add-camera | 'Sign in with Google to pair a phone' is placed immediately beside the 'Phone camera' radio button without … | rejected: the note sits next to the option it explains |
| S23 | low | hub-add-camera | The placeholder text 'https://example.com/clip.n' is truncated within the input box. | fixed (pass 2 commit) ("Link to an .mp4…") |
| S24 | low | hub-add-camera | The 'Fake data' debug pill is displayed prominently in the primary navigation next to 'Gemini Nano ready'. | rejected: dev-only pill |
| S25 | medium | hub-empty | The large hybrid count numbers ('0') are rendered in a geometric sans-serif typeface rather than the specif… | rejected: counts are Literata |
| S26 | medium | hub-empty | The empty state content (illustration, heading, description, and button) is cramped into the left third of … | rejected: first-run state (H9) |
| S27 | medium | hub-empty | A raw, unstyled HTML checkbox for 'Read critical alerts aloud' is placed directly between pill buttons in t… | rejected: the read-aloud toggle is a labelled pill (P35) |
| S28 | medium | hub-empty | Confusing and redundant audio controls: a 'Sound off' button, a 'Sounds' navigation button, and a warning b… | rejected: the pill states this tab's audio; the banner says how to fix it |
| S29 | low | hub-empty | Duplicate primary '+ Add a camera' call-to-action buttons are shown simultaneously in the top toolbar and i… | rejected: an empty state repeats its one action |
| S30 | low | hub-empty | 'Guest' and 'Switch mode' visually collide with minimal spacing and no delimiter or role badge styling. | rejected: one header on every screen (see pass 1) |
| S31 | low | hub-empty | The 'Fake data' pill uses a vivid yellow fill that commands high visual prominence directly adjacent to the… | rejected: dev-only pill |
| S32 | high | hub-rules-open | The connector line between cloud confirmations and frames exported is rendered as a blue dashed line rather… | rejected: brief §6 |
| S33 | medium | hub-rules-open | The third pool of the hybrid strip ('frames left the home') is pushed tightly against and visually clipped … | rejected: the drawer overlays by design (P15) |
| S34 | medium | hub-rules-open | Metadata strings under each rule run together without delimiters between the verification source, target sc… | rejected: the parts are separated by middots |
| S35 | medium | hub-rules-open | The 'Critical' tag on rule definitions uses red text on dormant and disabled configuration rows, violating … | fixed (pass 2 commit) (muted on switched-off rules) |
| S36 | medium | hub-rules-open | A 'Sound on' toggle is placed in the hub toolbar, conflicting with the mandate that UI sounds belong only o… | rejected: it is the tab's audio state |
| S37 | low | hub-rules-open | A bright yellow 'Fake data' developer badge is rendered in the hub header with high contrast, competing wit… | rejected: dev-only pill |

## Checked and passing (guidelines)

icon buttons labelled; no `div onClick`; no `autoFocus`; no `transition: all`; no `...`; `touch-action`, tap highlight, `overscroll-behavior: contain` on drawer and timeline, `content-visibility` on long event lists, `color-scheme`, `theme-color`, balanced headings, `tabular-nums`, font preload with `swap`, `role="status"`/`alert` on async updates (26 sites), one `h1` per screen.
