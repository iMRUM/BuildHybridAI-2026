# P78 — UX/UI review, one screen at a time: design

Status: written 2026-11-28 from the owner's screen-by-screen walkthrough. Queue item:
`docs/queue/items/P78-ux-ui-review-one-screen-at-a-time.md`. Per-screen decisions with notes:
`docs/design/p78/decisions.md` (the source of truth for each screen; this spec says how they hang
together and what the builder must know). Before screenshots: `docs/design/p78/before/`, taken
with `docs/design/p78/shoot.mjs`.

Chain notes (from `/pick`; keep them through plan and execution):
- You are already in this item's isolated worktree (`.worktrees/P78`). Do not create another
  worktree (skip `superpowers:using-git-worktrees`).
- When the chain reaches `superpowers:finishing-a-development-branch`, run `/pick done P78` first.
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).

## 1. Intent and why

P78 is the last item that changes the look before P19 films the demo video and P20 submits
(deadline Mon 2026-11-30 14:00 PT). P43 audited the UI against checklists; the owner had not yet
walked every screen and decided what it should look like. They did on 2026-11-28, picking per
screen from mocked alternatives (or giving their own). After P78 the look is frozen.

What the owner optimised for, read from their picks: one continuous "evening" feel for first
screens (sign-in, mode picker, join all dark on the painting); the hub as a calm camera wall
(fewer controls, cameras bigger, details one click away); phones that put the action under the
thumb; rules as a collection you pick from rather than a settings list; nothing a user doesn't need
until they need it (sounds only inside a rule).

## 2. Goals, non-goals, anti-goals

Goals: build every decision in `decisions.md` (1–11b), keep all tests green, keep the contrast
check at 0 FAIL, and take after screenshots for every screen.

Non-goals: the "Try the demo" entry (P14/P38); debug routes; new features beyond what a decision
names; the OS push notification's own text (service worker).

Anti-goals (would make this a failure even if it works):
- The hub navigating away from `/hub` or stopping monitoring when a panel, menu or popover opens;
  any `alert()` / `confirm()`.
- Red used for anything except danger; teal/blue used for anything except on-device/cloud.
- A new data model for rules (the collection must ride on the existing per-household `enabled`
  override).
- Losing existing behaviour: unsaved-rule guard (G1), Undo for household removals (C17), the
  sign-in code in the pairing QR (P54), wake lock on the node, push enable states.

## 3. Constraints

Standing ones (queue README): English UI; no unlicensed media or fonts (only `web/public/art/`
paintings, drawn/generated SVG, self-hosted Literata + Atkinson); Lamplight brief
(`docs/design/brief.md`) — motion rules §5 (only awake things move; responses 150–200 ms on
opacity/transform; reduced motion respected); contrast AA via `scripts/contrast-check.mjs`.

Brief amendments this item makes (write them into `docs/design/brief.md` §1/§2 as "Amended
2026-11-28 (owner, P78)"):
- Sign-in, mode picker and join are **always dark** (were: follow the system). Alerts, alert
  detail, household and the not-live node still follow the system.
- The painting may fill the whole first screen (sign-in, join) and appear as a fading top band on
  the mode picker.
- The live phone camera is dark and full-screen and may dim itself to a "night light".

## 4. Approaches

Per screen the owner saw 2–3 options (polish / restructure / bolder) and picked; where none fit,
they gave their own. Summary (details and wording in `decisions.md`):

| # | screen | options shown | picked |
|---|---|---|---|
| 1 | Sign-in | A polish · B full-bleed painting · C promise lines | B |
| 2 | Mode picker | A polish · B painted dark band · C device-aware | B+C, no "Suggested" tag |
| 3 | Hub layout | A slim strip · B side-rail path · C sentence | own: numbers behind ⓘ on Events; shared fixes kept |
| 4 | Add a camera | A grouped · B kind first · C tabs | B |
| 5 | Rules | A polish · B writer-first · C sentences | own: "Rules collection", one list, New rule = collection or custom |
| 6a | Digest + Ask | A polish · B conversation | B |
| 6b | Sounds | A drawer · B rules tab | own: only inside the rule editor |
| 7a | Tiles | A alarm band · B text on video | A |
| 7b | Decisions table | one proposal | plain words + chips |
| 8a | Pairing step | one proposal | ok |
| 8b | Phone camera | A polish · B full-screen + night light | B |
| 9 | Alerts list | A compact · B "Needs you" first | B |
| 10 | Alert detail | A polish · B answers at the thumb | B |
| 11a | Household | one proposal | ok |
| 11b | Join | A polish · B same as sign-in | B |

## 5. The design, by area

### 5.1 First screens (1, 2, 11b)
- A shared always-dark scope: generalise `useHubTheme` (sets `data-theme="dark"` on `<html>`,
  `color-scheme`, `theme-color`) to a route list: `/hub`, `/signin`, `/`, `/join/*`. The inline
  `<head>` script in `index.html` that prevents the parchment flash must cover the same routes.
- **Sign-in:** `first-screen.webp` covers the viewport; a gradient fades it into `--bg` from about
  55 % down; mark + "Hearthguard" (one row), the line, "Sign in with Google" (primary) and
  "Continue as guest" sit at the bottom. Text sits only on the opaque part of the gradient.
  Desktop: same composition, content column max ~28rem, bottom-left.
- **Mode picker:** the painting as a top band (~180 px on phone) fading into `--bg`, header on it;
  title "What is this device?" overlapping the fade; three cards. Wording: Hub "This laptop watches
  the cameras", Camera (was "Camera node") "This phone is a camera for the hub", Alerts "Get alerts
  on this phone". Device-aware: phone = `navigator.userAgentData?.mobile`, else
  `matchMedia("(pointer: coarse)")` and a narrow viewport. On a phone the Alerts card gets the
  highlighted outline (no tag); the Hub card is dimmed (still clickable) with "Best on a laptop: it
  needs Chrome's on-device AI". On a laptop the Hub card is highlighted. "Last used on this device"
  stays. P14's `FirstScreenFooter` slot stays at the foot.
- **Join:** the sign-in composition with "You're invited to a household", one sentence on what a
  backup contact gets, and "Sign in with Google to accept". Signed-in join states keep their
  current logic, restyled on the same dark ground.

### 5.2 Header (all screens)
- Phone: one row — mark + name, spacer, an **account menu** button (the user's name or "Guest" ▾)
  holding Household (Google users), Switch mode, Sign out. Desktop uses the same menu.
- The household status pill shows only when not ready (error, with Retry). My call: "Household
  ready" is noise once it is ready.
- Menus are buttons with a popover list (Escape and outside click close; focus returns).

### 5.3 Hub (3, 4, 5, 6a, 6b, 7a, 7b, 8a)
- **One top bar** on `/hub`: brand, "Gemini Nano ready" (and "Fake data" when faked), spacer,
  **Sound ▾** (sound on/off + "Read critical alerts aloud"), Rules, + Add a camera, account menu.
  The separate hub bar row goes. My call for the mechanism: Layout exposes a header slot the hub
  fills, so there is still one `<header>`.
- **Hybrid numbers behind ⓘ:** the full-width `HybridStrip` row is removed. The Events card header
  gets an ⓘ button (`aria-expanded`, label "Where it was decided") opening a panel over the card:
  on-device checks → cloud confirmations → frames that left the home (with a reason), sound clips
  checked in the cloud, median timings, and "Details". The same live counts as today; no count-up.
  "Details" widens the panel into the decisions table (7b). Escape / outside click / ⓘ close.
- **Layout:** cameras take the main column at full height; the right rail has Events (top) then
  "While you were out" + Ask. Banners stay between bar and main.
- **Tiles (7a):** footer on one line: room (Literata), source name, status + age, the teal/blue
  chip, ⋯ menu (Show boxes / Hide boxes, Remove — Remove keeps its inline confirm). An alarming
  tile: thicker `--crit-line` ring, and a solid `--crit` band across the bottom of the video
  "▲ <rule> · <where decided> · <age>" in `--crit-fg`. The awake breathing glow is unchanged.
  My call: "Show boxes" moves into ⋯ to keep the footer one line.
- **Decisions table (7b):** columns Time · Where (chip "This laptop" teal / "Cloud" blue) · What
  · Camera · Result · Took. Plain words, a single map in one module: frame-check → "Checked a
  frame", confirm → "Double-checked an alert", no-match → "Nothing seen", match → the rule name,
  dismissed → "Cloud said no — false alarm avoided", others → a readable phrase. The counters list
  (frames sent to confirm, cloud vision, snapshots, …) stays above the table.
- **Add a camera (4):** step 1 "What are you adding?" with four cards: This laptop's camera
  ("Camera and mic on this laptop"), A phone ("Scan a code with the phone"; disabled for guests
  with "Sign in with Google to pair a phone"), A video ("A file or a link, played as a camera"),
  A stream ("An IP camera through go2rtc"). Step 2: Name, Room, and only that kind's fields
  (laptop: camera + mic selects, devices listed on entry; video: file button + link; stream:
  stream URL, Has audio, go2rtc address + stream name with its hint). Back returns to step 1;
  Cancel closes. All in the camera area, never a route change.
- **Pairing (8a):** step 2 of "A phone" after Name/Room: QR, numbered steps beside it, "Copy link"
  (the long URL is not printed), waiting line → teal "Phone connected — watching" chip, Done.
  P54's sign-in code and its "Scanning this signs the phone in" line stay.
- **Rules (5):** drawer opens below the top bar. One list, **Your rules**: collection rules this
  home has on + custom rules (tag "custom"); rows show name, severity, teal/blue chip(s) for where
  it's decided, actions; click a row to edit. "+ New rule" shows a switch **From the collection |
  Custom**. From the collection lists every collection rule that is off, each with **Add**
  (= `enabled: true` override). Custom opens writer-first: one box "What should Hearthguard watch
  for?" + "Write it for me"; the result shows as a rule card (sentence, chip, severity) with Save
  and Test on a camera; the full form sits under "Change the details". "Built-in" becomes
  **Rules collection** everywhere in the UI. Removing: a collection rule's switch (or "Remove from
  my rules" in its editor) sets `enabled: false` and it goes back to the collection, with an 8 s
  Undo toast (same pattern as household). Custom rules keep their switch (pause) and Delete.
  My calls: the writer-first flow, chips and row-click come from option B as shown with it.
  Defaults unchanged: fire, fall, smoke alarm, baby crying start on.
- **Sounds (6b):** no Sounds button or panel on the hub. The rule editor's "Add sound" action
  opens a picker listing sounds with ▶ preview, plus "Upload a sound…" (file, then name) using the
  existing sounds repo and limits. Deleting an uploaded sound, if `SoundsPanel` offers it today,
  moves into the picker.
- **Digest + Ask (6a):** heading row "While you were out" with "since 13:04" and a ↻ button. The
  summary and each answer are bubbles with a chip from `TextAnswer.source`: device → teal
  "Written/Answered on this laptop", cloud → blue "…in the cloud", log → no chip. The question
  shows as a right-aligned bubble. Ask box below; one-line note "Reads event text only, never
  camera frames." Only the latest Q/A pair is kept (no history; my call).

### 5.4 Phone camera (8b)
- Not paired: title "Use this phone as a camera", three numbered steps in the new wording; no
  drawn phone. Other states (denied, missing, removed, taken over) keep their text, retitled
  "Camera" instead of "Camera node".
- Paired, before Start: room title, Rear/Front, Start (as now).
- Live: the preview fills the viewport (dark, `object-fit: cover`), the app header hidden; room
  name and the status pill on top, Stop at the bottom; meta (screen stays on, last ping, played
  sound) as one small line above Stop. After 30 s without a touch the screen dims to near-black
  with a faint lantern and "Watching the <room> · tap to wake"; a tap wakes it. Capture, wake lock
  and sound actions keep running. Status changes other than "Watching" (reconnecting, can't reach
  the hub) wake the screen. Reduced motion: no fade.

### 5.5 Alerts (9, 10)
- **List:** "Enable alerts" becomes a slim strip (all push states keep their text, in the strip).
  **Needs you**: unanswered critical alerts as red blocks with title · room, text, age, where, and
  "Seen it" + "Open" (Seen it uses the same ack call as the detail screen). **Earlier**: compact
  rows (title · room · age, chips on one line; answered state chip). UI sounds switch stays in the
  footer.
- **Detail:** the red block holds back link, room · time · age, title, text, one media box
  (picture, then the clip plays in the same box; the "on its way" states inside it) and the
  escalation countdown in plain words (existing `Countdown` logic). Below: verdict chips teal →
  blue with scores; "No backup contact yet. Add one" note when relevant; Read aloud as a small
  link. "Seen it" (large) and "False alarm" are pinned to the bottom (sticky, safe for the
  keyboard). Non-critical alerts use the same layout with a calm (non-red) block.

### 5.6 Household (11a)
- Members rows: name, role pill, ⋯ menu (Make primary/secondary, Remove; "Leave household" for
  non-owners). Undo toast unchanged.
- Backup contacts: "Invite a backup contact" shows QR + "Copy link" (no printed URL); open
  invites one line each, "Expires in 23 h · Revoke".
- Escalation: "Call the backup after" — 30 s · 1 min · 2 min · 5 min (segmented). A stored value
  outside these shows as a fifth selected choice ("45 s"). Range rules (15–600) stay in the data
  layer.

## 6. Verification and done

- `cd web && npm test` and `npm run build` pass; tests that assert old wording ("Camera node",
  "Built-in", the Sounds button, the hub bar, …) are updated to the new design, and new behaviour
  gets tests (rules collection add/remove + Undo, ⓘ panel open/close without navigation, Add a
  camera steps, alerts "Seen it" from the list, node dim/wake, decisions wording map, device-aware
  mode picker).
- `node scripts/contrast-check.mjs docs/design/contrast-pairs.json` → 0 FAIL, with every new
  text/background pair added (e.g. text on the alarm band, picture placeholder in the red block,
  night-light text, chips on `--soft`).
- `docs/design/p78/shoot.mjs` updated for the new UI and run to `docs/design/p78/after/`;
  `decisions.md` links each screen's before and after shots. Pairing, the signed-in household and
  the live node need a Google user: shoot them via the auth emulator if practical, otherwise
  record them by hand and say so.
- Owner sees the after shots before `/pick done P78`.

## 7. Left to the builder

Component structure, CSS organisation, exact spacing and sizes within the brief's scale, the
popover/menu implementation (accessible, no new dependency), the device-detection details,
the order of work, and wording of small labels not quoted above (plain, sentence case).
