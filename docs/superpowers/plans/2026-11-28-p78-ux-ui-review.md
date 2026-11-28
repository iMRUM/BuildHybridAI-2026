# P78 UX/UI review — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the owner's screen-by-screen decisions (1–11b) so the UI is final before the demo video.

**Architecture:** Presentation changes inside the existing Vite + React app (`web/src/ui/**`, `web/src/auth/SignIn.tsx`, `web/src/styles.css`). No data-model changes: the rules collection rides on the existing built-in `enabled` override; sounds reuse `SoundsRepo`; acks reuse `ackEvent`. Shared new pieces: an always-dark route scope, a `Menu` popover, a header slot the hub fills, a `PaintedScreen` first-screen layout.

**Tech Stack:** TypeScript, React 19 + react-router, Vitest + Testing Library, plain CSS (brief tokens), Playwright (screenshots only).

**Spec:** `docs/superpowers/specs/2026-11-28-p78-ux-ui-review-design.md`; per-screen wording and details in `docs/design/p78/decisions.md`. Read both before any task.

Chain notes: already in the item's worktree `.worktrees/P78` (do not create another; skip `superpowers:using-git-worktrees`). At finishing, run `/pick done P78` first. Ask choices and approvals with `AskUserQuestion`.

## Global Constraints

- All commands run from `/home/imry/Desktop/Imry/hackathons/BuildHybridAI-2026/.worktrees/P78/web` unless stated. Tests: `npm test`; types + build: `npm run build`.
- English UI, sentence case, plain verbs. No all-caps, no monospace data, no eyebrow labels.
- Colours: red (`--crit*`) only for danger; teal `--device*` = decided on this laptop; blue `--cloud*` = decided in the cloud. No new hex colours outside `styles.css` tokens; any new text/background pair goes into `docs/design/contrast-pairs.json` and `node scripts/contrast-check.mjs docs/design/contrast-pairs.json` (run from the worktree root) must stay 0 FAIL.
- Motion: only `opacity`/`transform`, 150–200 ms `ease-out` for responses; never `transition: all`; honour `prefers-reduced-motion`.
- The hub never navigates away from `/hub` because a panel, menu, popover or step opens or closes; no `alert()`/`confirm()`/`prompt()`.
- No new npm dependencies. Media only from `web/public/art/` (paintings) and drawn SVG.
- Keep: unsaved-rule guard (Discard your changes?), household Undo toasts, P54 sign-in code in the pairing QR, node wake lock, every push-support state's text.
- Commit after every task with the session trailer:
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_019cmVWDDC7V4mcMS52Lrirf`.

## Review Focus

1. Keyboard and Escape on every new popover/menu (Sound ▾, account ▾, tile ⋯, household ⋯, ⓘ panel): Escape closes, focus returns to the trigger, outside click closes, and on the hub nothing navigates. → tests in Task 2 (Menu) and Task 6 (ⓘ panel).
2. A rule removed from "Your rules" by mistake: the 8 s Undo restores it, and closing the drawer within the 8 s commits it (no lost write, no double write). → test in Task 9.
3. The phone camera dimmed while something goes wrong: a status change away from "Watching" (reconnecting, can't reach the hub) must wake the screen so the problem is visible. → test in Task 13.
4. A guest (anonymous) user on screens that need Google: "A phone" in Add a camera is disabled with the hint; the account menu has no Household entry; household shows the guest card. → tests in Tasks 2 and 8.
5. A household whose stored escalation delay is not one of 30/60/120/300 s (e.g. 45): it shows as a fifth selected choice and is not silently changed. → test in Task 16.

---

### Task 1: Always-dark first screens (theme scope)

**Files:**
- Modify: `web/src/ui/shell/useHubTheme.ts`, `web/index.html` (inline head script), `docs/design/brief.md` (§1/§2 amendment)
- Test: `web/src/ui/shell/useHubTheme.test.tsx`, `web/src/ui/shell/headTheme.test.ts`

**Interfaces:**
- Produces: `isAlwaysDark(pathname: string): boolean` exported from `useHubTheme.ts`; `applyTheme` / `useHubTheme` keep their names and signatures but use it.

- [ ] **Step 1: Tests.** In `useHubTheme.test.tsx` add `it("keeps sign-in, the mode picker and join dark")`: `isAlwaysDark` is true for `/hub`, `/hub/x`, `/signin`, `/`, `/join/h1/i1`; false for `/alerts`, `/alerts/h/e`, `/node`, `/household`. In `headTheme.test.ts` extend the existing head-script test so the script darkens `/signin`, `/` and `/join/a/b`, not `/alerts`.
- [ ] **Step 2:** Run `npx vitest run src/ui/shell/useHubTheme.test.tsx src/ui/shell/headTheme.test.ts` → FAIL.
- [ ] **Step 3:** Implement `isAlwaysDark` (exact paths `/`, `/signin`; prefixes `/hub`, `/join/`); `applyTheme` uses it. Update the `index.html` script's condition to the same list. Add to `docs/design/brief.md` §1 an "Amended 2026-11-28 (owner, P78)" block with the three amendments from spec §3.
- [ ] **Step 4:** Re-run → PASS. **Step 5:** Commit `feat(P78): sign-in, mode picker and join are always dark`.

### Task 2: Menu popover, account menu, header slot

**Files:**
- Create: `web/src/ui/shell/Menu.tsx`, `web/src/ui/shell/HeaderSlot.tsx`
- Modify: `web/src/ui/shell/Layout.tsx`, `web/src/styles.css`
- Test: `web/src/ui/shell/Menu.test.tsx`, existing Layout tests (grep `Switch mode` in `web/src/**/*.test.tsx`)

**Interfaces:**
- Produces: `Menu({ label, buttonLabel, children, align? }: { label: string; buttonLabel: React.ReactNode; children: React.ReactNode; align?: "start" | "end" })` — a button with `aria-haspopup="menu"`/`aria-expanded` and a `role="menu"` list; `MenuItem({ onSelect, children, danger? })` and `MenuLink({ to, children })`. Escape and outside click close; focus returns to the button; selecting an item closes.
- Produces: `HeaderSlotProvider`, `useHeaderSlot(node: React.ReactNode | null): void` — a screen puts its controls into the one header (between status and account menu); cleared on unmount.

- [ ] **Step 1: Tests** (`Menu.test.tsx`): `"opens on click and lists items"`, `"Escape closes and returns focus to the button"`, `"outside click closes"`, `"selecting an item runs it and closes"`. Layout tests: the account menu button shows `Guest` for an anonymous user and, opened, has `Switch mode` and `Sign out` but no `Household`; a Google user's menu has `Household`; the household pill is absent when ready and shows the error text + Retry on error.
- [ ] **Step 2:** Run them → FAIL.
- [ ] **Step 3:** Implement `Menu` (plain state + document listeners, no dependency). Layout: brand, status pill only when `household.status === "error"`, `<HeaderSlot />` outlet, spacer, account `Menu` (buttonLabel = who + "▾"; items: Household link for Google users, Switch mode link when `pathname !== "/"`, Sign out). Header is one row on 412 px (CSS: no wrap, name ellipsis).
- [ ] **Step 4:** Run the shell tests and `npm test` → PASS (update older Layout assertions to the menu). **Step 5:** Commit `feat(P78): one-row header with account menu and a header slot`.

### Task 3: Painted sign-in and join

**Files:**
- Create: `web/src/ui/shell/PaintedScreen.tsx`
- Modify: `web/src/auth/SignIn.tsx`, `web/src/ui/household/JoinScreen.tsx`, `web/src/styles.css`
- Test: sign-in tests (grep `Continue as guest` in `web/src/**/*.test.tsx`), `web/src/ui/household/JoinScreen.test.tsx`

**Interfaces:**
- Produces: `PaintedScreen({ title, children }: { title: React.ReactNode; children: React.ReactNode })` — full-viewport `first-screen.webp` cover, gradient to `--bg` from ~55 %, content block anchored bottom (max 28rem, left on desktop). Text only on the opaque part.

- [ ] **Step 1: Tests.** Sign-in: heading `Hearthguard` and both buttons still render inside a `.painted` container; the `FirstScreenFooter` action still renders when passed. Join (signed-out state): heading `You're invited to a household`, text contains `backup contact`, button `Sign in with Google to accept`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement `PaintedScreen`; SignIn uses it (mark inline with the name, one row; pitch line; buttons; errors and hint unchanged). JoinScreen's signed-out view uses it with the decided copy; its signed-in states keep their logic on the dark ground.
- [ ] **Step 4:** Run → PASS. **Step 5:** Commit `feat(P78): painted, always-dark sign-in and join`.

### Task 4: Mode picker (painted band, device-aware)

**Files:**
- Create: `web/src/ui/shell/device.ts`
- Modify: `web/src/ui/shell/ModePicker.tsx`, `web/src/modes.ts`, `web/src/styles.css`
- Test: `web/src/ui/shell/device.test.ts`, mode picker tests (grep `What is this device` in tests), `web/src/modes.test.ts`

**Interfaces:**
- Produces: `isPhone(nav?: Navigator, mq?: (q: string) => boolean): boolean` — `nav.userAgentData?.mobile` when defined, else `mq("(pointer: coarse)") && mq("(max-width: 820px)")`.
- Produces: `MODES` labels/blurbs: hub `Hub` / `This laptop watches the cameras`; node `Camera` / `This phone is a camera for the hub`; alerts `Alerts` / `Get alerts on this phone`.
- `ModePicker({ demo, phone? }: { demo?: FirstScreenFooterAction; phone?: boolean })` — `phone` defaults to `isPhone()`.

- [ ] **Step 1: Tests.** `device.test.ts`: mobile UA-data true → true; UA-data false → false; no UA-data, coarse + narrow → true; fine pointer → false. ModePicker with `phone`: Alerts card has class `suggested`; Hub card has class `dimmed` and text `Best on a laptop: it needs Chrome's on-device AI`; no element with text `Suggested`. With `phone={false}`: Hub card `suggested`, nothing dimmed. Only one `Mark` in the picker body. `modes.test.ts`: the new labels.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement; painting as a top band (~180 px phone, fading into `--bg`), title overlapping the fade; dimmed card stays a working link.
- [ ] **Step 4:** Run + `npm test` (fix any test asserting `Camera node` on the picker) → PASS. **Step 5:** Commit `feat(P78): mode picker with painted band and device-aware cards`.

### Task 5: Hub top bar in the header; Sound menu; no Sounds panel

**Files:**
- Modify: `web/src/ui/hub/HubScreen.tsx`, `web/src/ui/hub/SoundBanners.tsx`, `web/src/ui/hub/hub.css`
- Test: `web/src/ui/hub/HubScreen.test.tsx`

**Interfaces:**
- Consumes: `useHeaderSlot`, `Menu` (Task 2).
- Produces: `SoundMenu({ player, kv? }: { player: SoundPlayer; kv?: KV })` in `SoundBanners.tsx` — Menu labelled `Sound` whose button shows on/off state and whose items are "Turn sound on/off" and the "Read critical alerts aloud" checkbox (existing `ReadAloudToggle` behaviour).

- [ ] **Step 1: Tests** (`HubScreen.test.tsx`): the header contains `Gemini Nano ready` (or the fake pill), a `Sound` menu, `Rules`, `+ Add a camera`; there is no `.hub-bar` row and no button named `Sounds`; opening and closing the Sound menu leaves the location at `/hub`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** HubScreen fills the header slot with ModelStatus, SoundMenu, Rules, + Add a camera; removes the hub-bar row, the `showSounds` state and the `SoundsPanel` render (keep `useSounds` for uploads). `SoundsPanel.tsx` stays only if Task 11 reuses parts; otherwise delete it with its tests.
- [ ] **Step 4:** Run → PASS. **Step 5:** Commit `feat(P78): hub controls in the one header; Sound menu; no Sounds panel`.

### Task 6: Hybrid numbers behind ⓘ on Events; plain-words decisions table

**Files:**
- Create: `web/src/ui/hub/HybridPanel.tsx` (from `HybridStrip.tsx`, which is deleted)
- Modify: `web/src/ui/hub/EventTimeline.tsx`, `web/src/ui/hub/verdict.ts`, `web/src/ui/hub/HubScreen.tsx`, `web/src/ui/hub/hub.css`
- Test: `web/src/ui/hub/HybridPanel.test.tsx` (move the strip's tests from `components.test.tsx`), `web/src/ui/hub/verdict.test.ts`

**Interfaces:**
- Produces: `HybridPanel({ snap, text, onClose }: { snap: HubRouterSnapshot; text?: { device: number; cloud: number }; onClose: () => void })` — "Where it was decided": three counts as a short vertical teal → blue path (same plural wording and "without a reason" warning as today), sound clips, video clips (when > 0), medians, text tally, `Details` / `Hide details` toggling the counters list + table.
- Produces: `EventTimeline({ state, rules, now, info })` — new optional `info?: React.ReactNode` rendered as the panel when the header's ⓘ button (`aria-label="Where it was decided"`, `aria-expanded`) is on.
- Produces: `decisionWords(d: HubDecision): { where: RowWhere; whereLabel: "This laptop" | "Cloud" | "Not sent"; what: string; result: string }` in `verdict.ts`, replacing `decisionRow`. `what`: frame-check "Checked a frame", confirm "Double-checked an alert", audio "Listened to a sound", vision "Checked a frame in the cloud", snapshot "Sent a snapshot to phones", clip "Sent a clip". `result`: no-match "Nothing seen", match/confirmed → the rule name (else "Rule matched"), dismissed "Cloud said no — false alarm avoided", undecided "Cloud couldn't decide", failed "Check failed", dropped "Skipped (busy)", paused "Paused", capped/skipped with a stop → the existing STOP_LEAD text, cooldown "Cooling down", no-rule "No rule for this camera", attended "Someone was there", yielded "Left to another check", rejected "Not a real alarm".

- [ ] **Step 1: Tests.** `verdict.test.ts`: one case per `what` kind and per `result` outcome above (exact strings), and the two stop cases keep "Cloud limit reached"/"Cloud AI paused" with where `Not sent`/`This laptop` as today. `HybridPanel.test.tsx`: the moved strip tests (counts, plurals, without-a-reason warning, sr-only sentence) pass against the panel; `Details` shows a table whose header row is `Time · Where · What · Camera · Result · Took` and whose rows contain no raw codes (`frame-check`, `no-match`). EventTimeline: ⓘ toggles `info`; Escape closes it and focuses ⓘ; outside click closes it.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement; HubScreen drops `<HybridStrip>` and passes `<HybridPanel …>` as `info`. Rail order: Events, then digest. Panel is absolutely positioned over the Events card, widening to the rail + camera width when Details is open (CSS only).
- [ ] **Step 4:** Run + `npm test` → PASS. **Step 5:** Commit `feat(P78): hybrid numbers behind ⓘ on Events; decisions table in plain words`.

### Task 7: Camera tiles: one-line footer, ⋯ menu, alarm band

**Files:**
- Modify: `web/src/ui/hub/SourceTile.tsx`, `web/src/ui/hub/hub.css`
- Test: `web/src/ui/hub/components.test.tsx` (tile cases)

**Interfaces:**
- Consumes: `Menu` (Task 2). Tile props unchanged.

- [ ] **Step 1: Tests.** Calm tile: footer has room, source name, verdict text, the where badge and a `⋯` menu (label `Camera options`) with `Show boxes`/`Hide boxes` and `Remove`; `Remove` still asks the inline confirm. Critical tile (`alert="critical"`): an element `.tile-alarm-band` with text `▲ <rule name> · <badge label> · <age>`; the calm verdict text is not shown; no `.awake`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement; band uses `--crit` / `--crit-fg`, ring `--crit-line` 3 px; Show boxes moves from the footer link into the menu (behaviour via existing `useBoxToggle`).
- [ ] **Step 4:** Run → PASS. **Step 5:** Commit `feat(P78): one-line tile footer, ⋯ menu, alarm band on the video`.

### Task 8: Add a camera: pick the kind first; pairing step

**Files:**
- Modify: `web/src/ui/hub/AddSourcePanel.tsx`, `web/src/ui/hub/PairPhoneQr.tsx`, `web/src/ui/hub/hub.css`
- Test: `web/src/ui/hub/AddSourcePanel.test.tsx`

**Interfaces:**
- Props of `AddSourcePanel` unchanged. Internal `kind: null | "laptop" | "phone" | "video" | "stream"`.
- `PairPhoneQr` keeps its props; renders steps and `Copy link` instead of the printed URL.

- [ ] **Step 1: Tests.** Step 1 shows heading `What are you adding?` and four buttons `This laptop's camera`, `A phone`, `A video`, `A stream` with their hints; for `canPairPhone=false`, `A phone` is disabled and `Sign in with Google to pair a phone` shows. Choosing `A video` shows Name, Room, a file button and a link field and no go2rtc field; `A stream` shows Stream URL, Has audio, go2rtc address, Stream name; `This laptop's camera` lists devices without a Scan click (scan called on entry). `Back` returns to step 1; `Cancel` calls `onClose`. Adding a video still calls the manager as today (keep the existing add tests, re-driven through the steps). Pairing: shows the three numbered steps, a `Copy link` button, no element with the raw URL text, `Waiting for the phone…`, and when `statusOf` returns `live`, `Phone connected — watching`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run → PASS. **Step 5:** Commit `feat(P78): Add a camera picks the kind first; tidier pairing step`.

### Task 9: Rules collection, one list, New rule chooser

**Files:**
- Modify: `web/src/ui/hub/rules/RulesDrawer.tsx`, `web/src/ui/hub/rules/RuleRow.tsx`, `web/src/ui/hub/rules/BuiltinEditor.tsx`, `web/src/ui/hub/rules/rules.css`
- Create: `web/src/ui/hub/rules/CollectionPicker.tsx`
- Test: `web/src/ui/hub/rules/RulesDrawer.test.tsx`

**Interfaces:**
- Consumes: `RulesRepo.setBuiltinOverride(id, { enabled })`, existing `useDeferredAction` (household Undo hook, `web/src/ui/household/useDeferredAction.ts`) for the 8 s Undo.
- Produces: `CollectionPicker({ rules, onAdd }: { rules: Rule[]; onAdd: (id: string) => Promise<void> })` — built-in rules with `enabled === false`, each row name + severity + `Add`.

- [ ] **Step 1: Tests.** List view: one heading `Your rules`; no text `Built-in`; enabled built-ins and all custom rules listed, custom ones tagged `custom`; a disabled built-in is not listed. `+ New rule` shows a two-way switch `From the rules collection` / `Custom`; the collection view lists only disabled built-ins and `Add` calls `setBuiltinOverride(id, { enabled: true })`. Switching a built-in off in the list hides it at once, shows `Removed <name>. Undo`; Undo within 8 s → no repo write; after 8 s (fake timers) → `setBuiltinOverride(id, { enabled: false })` once; closing the drawer within the 8 s writes once. A custom rule's switch still pauses it (stays listed). The built-in editor has `Remove from my rules`. Rows: clicking the row opens the editor; chips `On this laptop` / `Cloud confirms` / `Cloud (sound)` per rule mode. Drawer `top` is below the header (class `rules-drawer` has no overlap with the header in a layout test via the CSS variable `--header-h`).
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement. UI word "Built-in" → "Rules collection" wherever shown (grep `Built-in` in `web/src/ui`).
- [ ] **Step 4:** Run + `npm test` → PASS. **Step 5:** Commit `feat(P78): rules collection, one list, New rule from the collection or custom`.

### Task 10: Custom rule: writer first

**Files:**
- Modify: `web/src/ui/hub/rules/CustomEditor.tsx`, `web/src/ui/hub/rules/rules.css`
- Test: `web/src/ui/hub/rules/CustomEditor.test.tsx`

**Interfaces:**
- Consumes: existing `writer` prop and `describe.ts` (rule sentence). Produces nothing new outside the file.

- [ ] **Step 1: Tests.** New custom rule shows one box labelled `What should Hearthguard watch for?` and `Write it for me`; no second "Describe it in your own words" box; the full form is inside a collapsed `Change the details` disclosure. After the writer answers, a rule card shows the name, a sentence starting `When`, the where chip and severity, with `Save rule` and `Test on a camera`; `Save rule` creates the rule as today. Editing an existing custom rule opens with the form expanded. Existing CustomEditor tests keep passing (adapt to the disclosure).
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(P78): custom rules start from "Write it for me"`.

### Task 11: Sounds inside the rule editor

**Files:**
- Create: `web/src/ui/hub/rules/SoundPicker.tsx`
- Modify: `web/src/ui/hub/rules/ActionsPicker.tsx`, `web/src/ui/hub/rules/RulesDrawer.tsx`, `web/src/ui/hub/HubScreen.tsx` (pass `soundsRepo`, `hid`, `uid` down)
- Test: `web/src/ui/hub/rules/pickers.test.tsx`

**Interfaces:**
- Consumes: `SoundsRepo` (`upload(hid, uid, file, name)`, `remove(hid, id)`), `BUILTIN_SOUNDS`, `onPreview`.
- Produces: `SoundPicker({ value, onChange, uploads, onPreview, onUpload, onRemove })` — `onUpload: (file: File, name: string) => Promise<string>`, `onRemove?: (id: string) => Promise<void>`. `ActionsPicker` gains `onUpload`/`onRemove` and uses it for each sound row.

- [ ] **Step 1: Tests.** "Add sound" opens a list: collection sounds (Bark, Clap, Siren, Chime) and uploads, each with ▶ calling `onPreview`; picking one sets the action. `Upload a sound…` takes a file, then a name, and calls `onUpload(file, name)`; the new sound becomes the selection. Upload errors (too big, wrong type) show the same messages `SoundsPanel` shows today.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement (move upload validation from `SoundsPanel` into `SoundPicker`; delete `SoundsPanel.tsx` and its tests if nothing else uses it; `useSounds`/`SoundsRepo` move to `web/src/ui/hub/sounds.ts`). **Step 4:** Run + `npm test` → PASS.
- [ ] **Step 5:** Commit `feat(P78): sounds live in the rule editor's sound picker`.

### Task 12: Digest and Ask as a short conversation

**Files:**
- Modify: `web/src/ui/hub/digest/DigestCard.tsx`, `web/src/ui/hub/hub.css`
- Test: `web/src/ui/hub/digest/DigestCard.test.tsx`

**Interfaces:**
- Consumes: `TextAnswer.source: "device" | "cloud" | "log"`.

- [ ] **Step 1: Tests.** Heading row: `While you were out`, the since time, a `Refresh` button rendered as ↻ with `aria-label="Refresh"`. Summary bubble with chip `Written on this laptop` (device) / `Written in the cloud` (cloud) / no chip (log). After asking: a question bubble with the question text and an answer bubble with `Answered on this laptop` / `Answered in the cloud`; a second question replaces the first pair. Note text is exactly `Reads event text only, never camera frames.`
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(P78): digest and Ask as bubbles that say where Gemini ran`.

### Task 13: Phone camera: steps, full-screen live view, night light

**Files:**
- Create: `web/src/ui/node/useIdleDim.ts`
- Modify: `web/src/ui/node/NodeScreen.tsx`, `web/src/ui/node/node.css`, `web/src/ui/shell/Layout.tsx` (hide header when the node is live: `data-fullscreen` on `<html>`)
- Test: `web/src/ui/node/NodeScreen.test.tsx`, `web/src/ui/node/useIdleDim.test.ts`

**Interfaces:**
- Produces: `useIdleDim(active: boolean, wakeKey: unknown, ms = 30_000): { dimmed: boolean; wake: () => void }` — dims after `ms` without pointer/touch/key while `active`; any change of `wakeKey` wakes.

- [ ] **Step 1: Tests.** `useIdleDim` (fake timers): not dimmed before 30 s, dimmed at 30 s, `wake()` and a `pointerdown` undim and restart the timer, a new `wakeKey` undims, inactive never dims. NodeScreen: unpaired shows heading `Use this phone as a camera` and three list items, the first containing `+ Add a camera` and `A phone`; no `Camera node` text anywhere on `/node`. Live: a `.node-live` full-screen container with the room name, the `Watching` pill and `Stop`; after 30 s `.night-light` with `Watching the <room> · tap to wake`; tapping removes it; a state change to `reconnecting` while dimmed removes it.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement (wakeKey = session state; night light is a black overlay with the faint mark; reduced motion → no fade). **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(P78): phone camera goes full-screen and dims to a night light`.

### Task 14: Alerts list: "Needs you" first

**Files:**
- Modify: `web/src/ui/alerts/AlertsScreen.tsx`, `web/src/ui/alerts/PushCard.tsx`, `web/src/ui/alerts/alerts.css`
- Test: `web/src/ui/alerts/alerts.test.tsx`

**Interfaces:**
- Consumes: `ackEvent` (via the screen's existing deps pattern, injectable `ack`).

- [ ] **Step 1: Tests.** PushCard `default` renders a slim strip with the sentence and an `Enable` button; other support states keep their texts. Feed: unanswered critical events render under heading `Needs you` with `Seen it` and `Open`; `Seen it` calls `ack(hid, id, "seen")` and the item moves to `Earlier`; all other events under `Earlier`, one compact row each with chips and an answered chip (`Seen` / `False alarm`). No `Needs you` heading when none is open.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(P78): alerts list puts open critical alerts first`.

### Task 15: Alert detail: alarm on top, answers at the thumb

**Files:**
- Modify: `web/src/ui/alerts/AlertDetail.tsx`, `web/src/ui/alerts/Countdown.tsx`, `web/src/ui/alerts/alerts.css`
- Test: `web/src/ui/alerts/alerts.test.tsx`

- [ ] **Step 1: Tests.** Critical detail: the `.alert-block` contains the back link, room · time · age, title, text, one `.alert-media` box (snapshot/clip states inside it) and, with a backup, the countdown sentence `<name> will be called in m:ss unless you answer.`; verdict chips `On the laptop · 91%` and `Cloud confirmed · 93%`; `Read aloud` is a link-style button; `Seen it` and `False alarm` live in a `.alert-answers` bar (sticky bottom). Warning detail: same layout, block without `.crit`. Existing ack/countdown/escalation tests keep passing.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(P78): alert detail with media in the alarm block and answers at the bottom`.

### Task 16: Household: ⋯ menus, invite sheet, escalation choices

**Files:**
- Modify: `web/src/ui/household/HouseholdScreen.tsx`, `web/src/ui/household/household.css`
- Test: `web/src/ui/household/HouseholdScreen.test.tsx`

**Interfaces:**
- Consumes: `Menu` (Task 2).

- [ ] **Step 1: Tests.** Each other member's row has a `⋯` menu (label `Options for <name>`) with `Make primary`/`Make secondary` and `Remove` (Undo toast unchanged); non-owner self row keeps `Leave household`. Invite: after `Invite a backup contact`, QR + `Copy link`, and no element showing the raw URL. Escalation heading `Call the backup after` with radio choices `30 s`, `1 min`, `2 min`, `5 min`; choosing one writes 30/60/120/300; a stored 45 shows a fifth checked choice `45 s` and nothing is written on render.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(P78): household with ⋯ menus, invite sheet and escalation choices`.

### Task 17: Contrast, after screenshots, decisions log

**Files:**
- Modify: `docs/design/contrast-pairs.json`, `docs/design/p78/shoot.mjs`, `docs/design/p78/decisions.md`
- Create: `docs/design/p78/after/*.png`

- [ ] **Step 1:** Add every new text/background pair introduced in Tasks 3–16 to `contrast-pairs.json` (at least: `--crit-fg` on the alarm band, picture-placeholder text in the red block, night-light text on its black, chips on `--soft`, cream text on the painting's opaque gradient end). Run `node scripts/contrast-check.mjs docs/design/contrast-pairs.json` from the worktree root → `0 FAIL`; fix tokens, not the check, if any fail.
- [ ] **Step 2:** Update `shoot.mjs` selectors for the new UI (account menu, ⓘ, steps of Add a camera, Rules collection, alerts) and add shots: `hub-info-open`, `hub-details`, `hub-add-kind`, `hub-add-video`, `hub-rule-collection`, `hub-rule-custom`. Fix the baby-crying seed's `ack` to `{ kind: "false_alarm", by: …, at: … }`. Try a Google user via the auth emulator for pairing, signed-in household and live node; if not practical, list those three as not shot.
- [ ] **Step 3:** With emulators and vite running (see the script header), run `PW_DIR=/home/imry/.npm/_npx/e41f203b7505f1fb/node_modules node docs/design/p78/shoot.mjs docs/design/p78/after` from the worktree root → every `wrote …` line, no `FAILED`.
- [ ] **Step 4:** In `decisions.md` add a "Before / after" column linking each screen's shots. Run `npm test` and `npm run build` in `web` → all pass; record the exact counts for the item Log.
- [ ] **Step 5:** Commit `docs(P78): after screenshots, contrast pairs, decisions linked`. Show the owner the after shots (visual companion) before `/pick done P78`.
