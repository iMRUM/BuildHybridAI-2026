# P42 Phone screens redesign: design

Queue item: `docs/queue/items/P42-phone-screens-redesign.md`. Brief: `docs/design/brief.md` (§2 palette, §3 type, §5 motion, §7 critical alert, §8 P42 notes). Mockup: `docs/design/directions/reading-lamp-alert-{light,dark}.png`.

## Chain instructions

- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P42` first.
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute docs/superpowers/specs/2026-11-21-p42-phone-screens-design.md` in place of `superpowers:writing-plans`.

## Why

The Pixel 7a camera node and the alert it receives are on screen in the video's fire scene. A critical alert must read at a glance and feel urgent; everything else on the phone stays calm, so the one loud thing is unmistakable.

## Goals, non-goals, anti-goals

- Goals: node, alerts feed, alert detail, household and join screens restyled to the brief in both themes (phones follow the system theme, already wired by P40). The critical alert detail matches the mockup, with a real escalation countdown.
- Non-goals: the hub (P41), the shell and header (P40), new features beyond the countdown, the audit pass (P43).
- Anti-goals: red on anything that is not danger; motion on anything not awake; all-caps or eyebrow labels; monospace data; surveillance look (REC dots, crosshairs); touch targets under 44 px (alert buttons 52 px); browser `alert()`/`confirm()`.

## Approaches

1. **Restyle in place (picked).** Keep the components and routes; change markup where the brief needs it, rewrite the three CSS files on P40's tokens, and add a small countdown component. Least risk to the tested behaviour (push, ack, media loading, WebRTC session).
2. Shared phone layout component for all five screens: tidier, but moves code the brief does not ask to move and churns tests.
3. Rewrite the screens from the mockup: most freedom, highest regression risk two weeks before the deadline.

Node screen while streaming (owner, 2026-11-21): **live view**, not a dimmed "lamp mode".

## Design

### Alert detail (brief §7)

- Critical: full-width solid `--crit` block, `--crit-fg` text: "Kitchen · 22:02" (room and clock time, `--t-sm` 600), rule name as the title (Literata 600, `--t-xl`), alert text under it. Same red block in both themes.
- Warning and info: the same layout on `--card` with a `--line` border; the meta line for a warning uses `--warn`. Never red.
- Then: snapshot or clip (`--r-md`), verdict line in `--muted`, countdown box, then **Seen it** (primary, amber) and **False alarm** side by side at 52 px (stacked under 360 px), then **Read aloud** full width (44 px+). After an ack, the buttons give way to "Marked Seen 2 min ago" in a `--soft` box.
- The "All alerts" back link stays above, at 44 px tap height.
- The all-caps severity label goes; the red block (or its absence) carries severity, and the block has an accessible "Critical alert" label (visually hidden).

### Escalation countdown

- Shown only for critical events with no ack.
- The deadline is `createdAt + household.settings.escalateAfterSec`. It ticks once a second (a 1 s clock only while the box is shown). The time uses `tabular-nums`.
- Who: the household's secondary members' display names from `watchProfiles` (skipped for anonymous users). With one secondary: "If nobody answers, Dana gets this alert in 0:42." With several: "…your backup contacts get…". With none: "No backup contact yet." plus a link to Household (primaries only see the link).
- At or past the deadline but `escalatedAt` still null: "Sending to Dana…" (the scheduled function runs every minute).
- Once `escalatedAt` is set: "Sent to Dana at 22:03." If the viewer is a secondary member: "Nobody answered in time, so this came to you."
- Builder's call: the pure text logic lives in a tested helper (`escalationLine(event, settings, names, viewerRole, now)`); the box is `--soft` with `--fg` text.

### Alerts feed

- Title "Alerts" (Literata). The push card is a `.panel` card; the foreground banner is unchanged in behaviour.
- Rows are cards (`--card`, `--line`, `--r-md`, 44 px+). Critical rows with no ack get a 4 px `--crit` left bar and the rule name in `--crit-text`. Once acked they go quiet like the others. Warning rows get a `--warn` left bar; info rows get none.
- Row content: rule name (`--t-lg`, 600) and room; alert text; a meta line "22:02 · 3 min ago"; a where-badge, teal **On the laptop** (`badge-device`) or blue **Cloud confirmed** / **Heard in the cloud** (`badge-cloud`, the latter when there was no on-device verdict); plus an ack badge.
- Builder's call: "On the laptop" rather than the hub's "On this laptop", because on the phone "this" would be wrong.
- Pending or dismissed rows are dimmed as today.

### Camera node (live view)

- Header block: the room name in Literata (`--t-xl`), with the camera name in `--muted` under it.
- Before Start: the Rear/Front segmented control (44 px), then **Start** (primary, 52 px, full width).
- While running: the preview (`--tile-bg`, `--r-md`) wrapped in P40's `.awake` (the breathing glow) only while live. Under it, a status pill: "Watching" with a static glowing amber dot when live, `--warn` for connecting or reconnecting, `--crit-text` and `--crit-line` for "Can't reach the hub" and "Hub not answering". Then the quiet meta lines in `--muted` (screen stays on, last ping, last sound played), then **Stop** (secondary, 52 px, full width).
- Not paired: an empty state with a drawn SVG (the lantern mark with a phone outline, `currentColor` in `--accent-line`) and the existing QR hint copy. Denied, missing and failed states keep their copy, in the shared state components.

### Household

- `.panel` sections: **Members** (name; a role pill "Primary" or "Backup"; actions as 44 px buttons), **Invite a backup contact** (button; then the link in body font, not monospace, Copy, the QR on white), **Open invites**, and **Escalation** ("Escalate after (seconds)" field with its hint).
- Builder's call: the role pill text reads "Backup" for `secondary`, matching the join copy ("backup contact").

### Join

- A centred `.panel` card with the mark (40 px), a heading "Join Dana's household" (Literata), the existing explanatory sentence, and **Accept** (primary) / **Not now** at 44 px+. The sign-in and error variants use the same card.

### Tokens, motion, contrast

- Use only P40 tokens. Add any new text/background pair to `docs/design/contrast-pairs.json` and keep `node scripts/contrast-check.mjs docs/design/contrast-pairs.json` green.
- Only the live preview breathes; reduced motion follows P40's block. Transitions list properties explicitly.

### Verification

- Existing tests updated where copy or structure changed; new tests for `escalationLine` (each branch), the countdown rendering, feed row classes and badges, and the node's `.awake` only when live.
- `cd web && npm test` and `npm run build` pass.
- Playwright screenshots against the emulators (light and dark, 412 px wide): node (idle and live), feed, critical detail, household and join, in `docs/design/p42/`.
- Pixel 7a: screenshots of the node and a critical alert in both themes (via `adb exec-out screencap` if the phone is attached, otherwise the owner takes them), in the item Log.
- Run the `web-design-guidelines` skill over the five screens before closing.

## Left to the builder

Exact spacing, the SVG drawing for the node empty state, test structure, and how the screenshot data is seeded (emulator fixtures).
