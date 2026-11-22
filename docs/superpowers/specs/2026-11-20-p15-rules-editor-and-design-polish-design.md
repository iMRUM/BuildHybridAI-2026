# P15 — Rules editor and design polish (design)

Queue item: `docs/queue/items/P15-rules-editor-and-design-polish.md`. Project spec: `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §1, §5.2, §5.5.

**Session instructions (carry into the plan):**
- You are already in this item's isolated worktree (`.worktrees/P15`). Do not create another worktree (skip `superpowers:using-git-worktrees`).
- When you reach `superpowers:finishing-a-development-branch`, run `/pick done P15` first, which closes the item and then finishes the branch.
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of `superpowers:writing-plans`.

## 1. Intent and why

Design is a quarter of the judging score: "a complete, coherent product experience, not just a technical proof of concept". Today the rules data layer (P05) is complete, but no screen lets a user see or change rules: the only rule UI is the hidden `?debug=actions` panel. The hub has a small set of colour tokens, while the node, alerts and household screens use plain styles. P15 delivers:

1. A **rules editor** on the hub: built-in toggles and edits, and custom rules (create, edit, delete) with source and action pickers, plus a **"Test on a camera" preview** that asks on-device Nano about the current frame. That preview is the most visible hybrid-AI moment for the demo video (P19).
2. **One visual system** across the shell, hub, node, alerts, household and join screens, with the phone screens checked on the Pixel 7a.
3. **Empty, loading and error states** on every screen.

The owner handed the "how" to the builder ("go ahead with your recommendations"). Every choice below is the builder's call unless it is marked as coming from the project spec or the queue item.

## 2. Goals, non-goals, anti-goals

**Goals**
- A user can manage every rule from the hub without leaving it, and the hub keeps monitoring while they do.
- A user can type "Cat on the kitchen counter", pick a camera, press **Test**, and see Nano's on-device answer within seconds. Nothing leaves the laptop.
- Hub, node, alerts, household, join, mode picker and sign-in look like one product, in light and dark mode.
- Every screen has an explicit empty, loading and error state.

**Non-goals**
- Router or inference changes (P31 holds `web/src/inference/router`). The tile-verdict vs event-outcome alignment and showing `decidedRuleIds` stay deferred.
- Uploading sounds from the rule editor (the Sounds panel already does that; the editor lists uploaded sounds).
- Editing built-in prompts, severities or `confirmInCloud` (the spec says built-ins can only be toggled and have their sources and actions edited; P15 also lets cooldown be edited, which `BuiltinOverride` already supports).
- A cloud-vision or audio test preview.
- New illustrations, photos or icon fonts.

**Anti-goals**
- The editor must never stop or restart the hub's monitoring (no route change away from `/hub`).
- The test preview must never send a frame to the cloud. If Nano is unavailable, the button is disabled with the reason; there is no cloud fallback.
- No browser `confirm()`/`alert()` dialogs (they block the hub and Chrome automation). Deletes use an inline confirm.
- No third-party media, logos or fonts (hackathon rules). System font stack only; icons are small inline SVGs drawn for this project.

## 3. Constraints

- One Vite + React + TypeScript app. English UI. Develop against the emulators.
- Item `touches`: `web/src/ui`. Two small, additive exceptions (builder's call, noted for the merge):
  - `web/src/rules/rulesRepo.ts`: add `resetBuiltinOverride` (deferred minor from P05). P31 also touches `web/src/rules`, so keep the change an appended function only.
  - `web/src/styles.css`: the global tokens and shared components.
- The preview reuses exported helpers from `web/src/inference/router` (`buildQuestions`, `buildDevicePrompt`, `parseDeviceReply`, `isDeviceMatch`, `onDeviceRunner`, `nanoAvailability`) and `startVideoSampler` from `web/src/triggers`. It imports them and does not modify them.
- Firestore rules already allow the owner to write `rules/*` (P05). No rules change.
- Existing tests must keep passing (`cd web && npm test`, `npm run build`, `npm run test:rules`).

## 4. Approaches considered

**Where the editor lives**
- **A. A drawer over the hub (chosen).** A "Rules" button in the hub opens a right-hand panel. The hub (router, pipelines, tiles) stays mounted, so monitoring continues and the preview can reuse the live sources.
- B. A `/hub/rules` route. It is simpler to lay out, but leaving `/hub` unmounts `HubBody`, which stops every pipeline and the router lock. That breaks an anti-goal.
- C. A tab that replaces the event timeline column. It keeps the hub running, but the editor's forms are too cramped in a 22 rem column, and it hides the timeline while you test.

**How the preview runs Nano**
- **A. A UI-side one-shot check (chosen).** The editor grabs one JPEG from the source's live stream (`startVideoSampler(stream).encodeJpeg()` on the stream from the idempotent `LiveSource.start()`), builds the same prompt the router uses with one question (`buildQuestions([draftRule])`), and runs it through `onDeviceRunner`. It changes no router code and uses the exact prompt the rule will get in production.
- B. A new `router.testRule()` method. That is cleaner in principle, but it touches the router, which P31 is changing now.
- C. Save the rule, then watch the timeline. That is no preview at all, and it creates events.

**Visual system**
- **A. Evolve the existing warm "hearth" tokens into a shared system (chosen).** The orange accent, the on-device teal and the cloud blue already carry meaning on the hub (the hybrid counter, badges). Promote them to `styles.css`, add scales and shared components, and restyle every screen with them.
- B. A new identity. It costs more, risks inconsistency in the remaining nine days, and throws away meaning that the hub's colours already carry.
- C. A component library (Radix, MUI). It adds a dependency and its look; it is overkill for about ten screens.

## 5. Design

### 5.1 Visual system (`web/src/styles.css`)

Tokens (light and dark, as today), with everything moved here from `hub.css`:
- Colour: `--bg --fg --muted --line --card --accent --accent-fg --error --ok --warn --crit --cloud --device --tile-bg`, plus soft tints for banners: `--warn-bg --error-bg --info-bg`.
- Spacing scale `--s1…--s6` (0.25, 0.5, 0.75, 1, 1.5, 2 rem). Radius `--r-sm 0.5rem`, `--r-md 0.75rem`, `--r-pill 999px`. One shadow, `--shadow-panel`, for the drawer.
- Type: system stack; sizes `--t-sm 0.85rem`, `--t-md 1rem`, `--t-lg 1.25rem`, `--t-xl 1.6rem`. Headings are weight 650.

Shared classes (one definition each; screens drop their local copies):
- Buttons: default, `.primary`, `.danger`, `.link`, `.icon`; `.compact` for the 36 px hub variant; 44 px minimum on phones.
- Form controls: `input`, `select`, `textarea`, `.field` (label, control, hint, error), `.switch` (an accessible toggle: `<input type=checkbox role=switch>`), `.chips` (checkbox chips for sources and actions).
- Surfaces: `.card`, `.panel`, `.drawer`, `.banner` (`.info`, `.warn`, `.error`), `.pill`, `.badge`, `.sev-info`/`.sev-warning`/`.sev-critical`, `.where-device`/`.where-cloud`.
- `.sr-only` moves here from `hub.css`.

Brand: the header shows a small inline-SVG mark (a shield with a flame, drawn for this project) next to "Hearthguard". The header is tidied into brand, household status, a spacer, then account controls, with a sign-out error shown as a `.banner.error` under the header rather than inline in the flex row (knowledge-log note).

### 5.2 State components (`web/src/ui/shell/states.tsx`)

- `<Loading label="Loading household…" />`: a muted line with a small spinner, `role="status"`.
- `<Empty title hint? action? />`: a dashed card with a short sentence and an optional button.
- `<ErrorState message onRetry? />`: a `.banner.error` with `role="alert"` and an optional Retry button.

`HouseholdError` keeps its text and renders through `ErrorState`.

**Inventory**: each screen gets all three (or a stated reason why one cannot happen):

| Screen | Loading | Empty | Error |
|---|---|---|---|
| Mode picker | n/a (static) | n/a | n/a |
| Sign-in | signing in… | n/a | sign-in failed + retry (existing; restyle) |
| Hub | household / router starting | no sources (existing) | household, router, sources (existing banners; restyle) |
| Hub event timeline | loading events | "No events yet" | watch error |
| Rules drawer | loading rules | "No custom rules yet" with "New rule" | watch error; save, delete and test errors inline |
| Sounds panel | loading | no uploads | upload/delete error (existing) |
| Node | loading (existing) | n/a (one camera) | load errors (existing; restyle) |
| Alerts feed | loading (existing) | "No alerts" | watch error |
| Alert detail | loading | not found | error |
| Household | loading | no members/invites | watcher, clipboard, save errors |
| Join | loading invite | n/a | invalid or expired invite, join failure |

Where `watchRules`/`watchEvents` have no error callback today (the P09/P10 deferred minor), the UI hooks in `web/src/ui` pass an `onError` callback that the repos already forward to `onSnapshot`. If a repo function does not accept one, add an optional `onError` parameter to it (an additive change to `rulesRepo.ts`/`eventsRepo.ts`).

### 5.3 Rules drawer (hub)

**Entry point**: a "Rules" button in the hub's top area (next to the hybrid strip), and also in the "No sources" empty state. It opens `RulesDrawer` from the right (`min(34rem, 100vw)`, full height, `role="dialog"`, `aria-modal="false"`, Esc closes it, focus moves to its heading). The hub stays visible and running.

**List view**:
```
Rules                                         [+ New rule] [×]
Built-in
 [●] Unattended fire      👁 visual  CRITICAL  push · siren · escalate   All cameras   Edit
 [●] Fire or smoke (people present) ...
 [○] Glass breaking or loud crash   🎙 audio  WARNING  push              All mics      Edit
Your rules
 [●] Cat on the counter   👁 visual  INFO     sound: bark on detecting   Kitchen cam   Edit
 (empty: "No custom rules yet. Describe something to watch for, like 'cat on the kitchen counter'." [New rule])
```
- Each toggle saves immediately (`setBuiltinOverride({enabled})` / `updateCustomRule({enabled})`), shows a pending state, and on failure reverts and shows an inline error.
- The source summary reads "All cameras" / "All mics" or the source names (resolved from the hub's sources; unknown ids show as "removed source").

**Built-in editor** (Edit on a built-in): name, its `detect` text read-only, severity read-only. Editable: Sources picker, Actions picker, Cooldown. **Save** writes only the changed fields with `setBuiltinOverride`. **Reset to defaults** calls the new `resetBuiltinOverride(db, hid, id)`, which deletes the override doc (keeping it simple: a full reset to defaults, including `enabled`). There is no Delete for built-ins.

**Custom editor** (New rule / Edit), one scrolling form in this order:
1. **What should Hearthguard watch for?** A `textarea` (`detect`, ≤300 characters, with a counter), placeholder "A cat on the kitchen counter".
2. **Look or listen**: a segmented control for `visual` (cameras, checked on-device) or `audio` (mics, checked in the cloud), with a one-line explanation of where it runs.
3. **Name**: prefilled from the sentence (first 60 characters, first letter capitalised) until the user edits it.
4. **Where**: the Sources picker, filtered to sources whose modalities match.
5. **Then**: the Actions picker.
6. **More**: severity (info, warning, critical; default info), cooldown in seconds (default 30), "Double-check in the cloud before acting" (`confirmInCloud`, default off), and Enabled (default on).
7. **Test on a camera** (visual only; see §5.4).
8. **Save** (primary) and **Cancel**; on edit, **Delete rule** (`.danger`) with an inline "Delete 'Cat on the counter'? [Delete] [Keep]" confirm.

Validation runs on the client with `validateCustomRule` before saving, mapped to the matching field (the error text starts with the field name). Save is disabled while the form is invalid or saving. Repo errors show under the buttons.

**Sources picker**: "All cameras" (or "All mics") as one chip, then one chip per matching source with its name and room. Choosing a specific source clears "All", and clearing every specific source re-selects "All". It stores `"all"` or a list of ids.

**Actions picker**: checkbox rows for Push to phones, Siren on the hub, and Escalate to backup contacts (only shown as enabled when Push is on; the hint reads "if nobody responds in time"). Sound rows are repeatable, up to `MAX_ACTIONS` actions in total: a sound select (built-ins `bark`, `clap`, `siren`, `chime` plus uploaded sounds from `useSounds`) and a "play on" select (`detecting` = "the device that saw it", `hub`, `all`), with a ▶ preview through the hub's player and a remove button. A disabled-state hint covers the case where no sound is possible.

**Data access**: the drawer receives `rules` from a `useRules(hid, watchRules)` hook (the full `Rule[]` with loading and error states; `useRuleIndex` stays for the timeline) and a `RulesRepo` dependency `{ setBuiltinOverride, resetBuiltinOverride, createCustomRule, updateCustomRule, deleteCustomRule }` that defaults to Firebase and is injectable for tests, in the same style as `SoundsRepo`.

### 5.4 Test on a camera (preview)

Shown for visual custom rules (new or edited) when the hub has at least one live video source.

```
Test on a camera   [Kitchen cam ▾]  [Test now]
  ✓ Match — 0.86 confidence · "grey cat standing on counter"
  On-device Gemini Nano · 1.9 s · this frame stayed on this laptop
  [frame thumbnail]
```
- `useRuleTest({ ai runner, availability })` exposes `test(source: LiveSource, detect: string)` and returns `idle | running | {match, confidence, note, latencyMs, personPresent, jpegUrl} | {error}`.
- Steps: `stream = await source.start()`; a one-off `startVideoSampler(stream)`; wait for the first decodable frame (≤2 s, else error "camera has no picture yet"); `encodeJpeg()`; stop the sampler; `questions = buildQuestions([{...draft, id: "preview", kind: "custom"}])`; `runner({prompt: buildDevicePrompt(questions), jpeg, timeoutMs: DEVICE_TIMEOUT_MS})`; `parseDeviceReply`; `isDeviceMatch(answer)` decides ✓ or ✗.
- The runner defaults to `onDeviceRunner(getAI(app, …))`, built lazily once per hub tab. Availability comes from the hub snapshot's `model.state`. When it is not `available`, the button is disabled with "On-device AI isn't ready on this hub" (and "downloading n%" when known).
- A test result is never written to Firestore, never creates an event and never uploads anything. The thumbnail is an object URL, revoked on unmount.
- Audio rules show instead: "Sound rules are checked in the cloud when a sound trigger fires. Save the rule and play the sound near a mic to try it."

### 5.5 Screen polish (consistent language)

- **Shell**: the header as in §5.1. The mode picker cards get the mark, an icon per mode (hub, camera, bell) and one line each. On sign-in, the same card style.
- **Hub**: drop the duplicated tokens and button styles from `hub.css` (keep the layout and tile rules). Banners use the shared `.banner` variants. The timeline gets the shared empty and error states.
- **Node (phone first)**: the camera name and room as a title, the status as a large coloured pill (connecting, live, can't connect), a full-width primary Start/Stop, the camera choice as a segmented control, and the video at 16:9 with rounded corners. Check the layout at 412×915 (Pixel 7a CSS viewport).
- **Alerts (phone first)**: alert rows as cards with a severity stripe on the left (`--crit`/`--warn`/`--muted`), the time on the right, and an on-device/cloud badge. The detail page uses a large severity header, the snapshot or clip, and two full-width ack buttons. The push card uses the shared card style.
- **Household / Join**: shared fields and cards. Fix the deferred minors:
  - a revoked invite clears its link and QR from the screen;
  - the delay input re-syncs from Firestore when not focused, and saves only on change;
  - watcher and clipboard errors clear on the next success.

### 5.6 Testing

- Component tests (Vitest + Testing Library, existing patterns): `RulesDrawer` (list, toggles revert on failure, built-in edit/reset, custom create/edit/delete with inline confirm, validation messages, source/action pickers including the "All" logic, escalate needing push); `useRuleTest` with a fake runner and a fake sampler (match, no match, unparseable reply, no frame, Nano unavailable); the state components; the household minors.
- Emulator test (`npm run test:rules`): `resetBuiltinOverride` removes the override so `listRules` returns the default again; the owner may do it and a secondary may not (already covered by the rules, asserted once).
- `npm run build` (typecheck) and `npm test` stay green.
- Manual: in the hub against the emulators, create "Cat on the counter", test it on a camera (needs Nano in Chrome on the laptop), and toggle a built-in. Screenshot the hub, node and alerts at desktop and 412×915 in light and dark (Playwright), then the owner checks node and alerts on the Pixel 7a (the *Done when* requires the real device).

## 6. Builder's calls (settled after the builder check)

- **Imports**: deep-import `inference/router/devicePrompt.ts` and `deviceModel.ts` (and `DEVICE_TIMEOUT_MS`) rather than adding to the router barrel, so no file in P31's area changes.
- **Nano contention**: the preview is a rare, user-initiated, single in-flight call (the button is disabled while running) with the router's 30 s timeout. It is not routed through the router's queue. A slower router check during a test is acceptable. A failure shows "Nano is busy or failed: <reason>. Try again."
- **AI instance**: `getAI(app, { backend: new GoogleAIBackend(), useLimitedUseAppCheckTokens: true })`, the same call as `firebaseRouter.ts` (Firebase caches the instance per app and backend). It is built lazily in a default factory and is injectable in `useRuleTest` for tests.
- **`onError`**: add an optional trailing `onError?: (e: Error) => void` parameter to `watchRules` and `watchEvents`. It is backward-compatible, and it is the only change to existing lines in `rules/*Repo.ts`. Keep the diff to the signature and the `onSnapshot` call.
- **Test source list**: the camera select lists only sources whose `status()` is `live` and that carry video, phone nodes included. With none, the section reads "Start a camera to test this rule".
- **Built-in source picker**: filtered by the rule's `modality` (all built-ins have one), the same as custom rules.
- **Screenshots**: Playwright captures, saved to the session scratchpad and not committed. They are acceptance evidence for the item Log. Attach two or three of them to the item Log only if the owner asks.

## 7. Left to the builder

- Exact colours of the new tint tokens, spinner styling, icon drawings, and copy wording within the tone above (plain, calm, specific).
- The component split inside `web/src/ui/hub/rules/` (suggested: `RulesDrawer.tsx`, `RuleRow.tsx`, `BuiltinEditor.tsx`, `CustomEditor.tsx`, `SourcesPicker.tsx`, `ActionsPicker.tsx`, `useRules.ts`, `useRuleTest.ts`, `rules.css`).
- Whether the `?debug=actions` panel's "create test rule" stays (keep it; it is dev-only).
- Order of work: tokens and states first, then the drawer, then the preview, then the per-screen polish, then the screenshots.
