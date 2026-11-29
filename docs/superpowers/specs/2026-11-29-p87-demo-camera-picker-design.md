# P87 — Demo camera picker and autoplaying shuffle cards

Item: `docs/queue/items/P87-demo-camera-picker-3x3-scenario-grid-an.md`. Date 2026-11-29.

Session lines (keep):
- You are already in this item's isolated worktree (`.worktrees/P87`). Do not create another worktree (skip `superpowers:using-git-worktrees`).
- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P87` first.
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of `superpowers:writing-plans`.
- Design every new screen and control with the Impeccable skill (`impeccable:impeccable`), and record an Impeccable critique pass (owner, 2026-11-29).
- Landing: this branch has P84's branch merged in (P84's web code is done; its Pi generation runs for hours). P87 lands after P84, or together with it. Say so before any merge.

## Intent

Today "Try the demo" drops a judge into one fixed household with every demo camera. The owner wants the judge to **choose what to see**: a grid of scenario cameras, each a use case with its rules already loaded. One tap reaches every alert type (on-device, cloud-checked, audio, custom rule, escalation). **Contrast pairs** show that Hearthguard also stays quiet, or alerts more softly, when nothing is wrong (owner, 2026-11-29: "flooding / not flooding, dangerous waves / safe"). In the hub, every card keeps playing fitting clips by itself, so the hub stays alive without any setup.

Success: a judge presses "Try the demo", picks a few cards, presses Start, and sees those cameras in the hub, each playing and moving through its scenario's clips. Each camera's rule fires on its positive clips and stays quiet on its calm partner.

## Goals

1. A camera picker screen between "Try the demo" and the hub, with 14 cards (the grid may be bigger than 3×3, owner).
2. The hub gets only the selected cameras, and only their rules are seeded.
3. "Change cameras" in the demo hub reopens the picker with the current selection. Applying it adds or removes cameras and rules for the same guest.
4. Every demo card moves on to its next clip when the current clip ends. Shuffle (from P84) jumps ahead early.
5. Six new cameras with bundled clips: the smoke alarm, fire with people present, calm creek, dangerous waves, calm waves, and chainsaw in the forest.

## Non-goals

- No change to the detection pipeline, the router or the rules engine.
- No new Veo generation. P87's new clips come from P53's committed eval set and `assets/demo/`.
- No change to the Pi generator or P84's manifest.
- The hub layout redesign stays P83's.

## Anti-goals

- A card whose rule does not fire on its own positive clips, or a "calm" card that fires. That is worse than leaving the card out.
- A picker that slows down a judge who just wants to see something: Start must be one tap away.
- Cameras the judge did not pick still running hidden and spending on-device checks.

## Constraints

- Hackathon rules: English UI, synthetic media listed in `LICENSES.md`. P53's clips are already listed in `assets/generated/P53/LICENSES.md`.
- Browsers block sound before the user acts, so cards stay muted. Audio cards run through the existing audio path (as the baby mic does today).
- `web/src/ui/hub` and `web/src/ui/shell` are also changed by P83 (in progress). P87 adds one button to the demo hub and keeps that touch small.
- Deadline: submission 2026-11-30 14:00 PT. Deploying to hosted (`hosted:firebase` is not in P87's touches) is a step the owner approves.

## Approaches

Where the new clips are served from (owner picked A, 2026-11-29):

- **A. Bundled with the app (picked).** A hand-picked set of P53 clips (only the ones its eval judged correctly), about 6–8 per card, 8 s each, about 0.65 MB each: roughly 30 MB in total, served at `/demo/` by `web/vite/demoClips.ts`, as the original four clips are. They work if Storage or the manifest fails, and nothing races the Pi.
- B. Upload to `demo-clips/` and merge into P84's manifest. Rejected: the Pi is the manifest's only writer (lock, full rewrite), so the laptop would race it. These clips never went through P84's gate, and publishing freezes at the deadline.
- C. A second manifest in Storage for P87. Rejected: one more fetch that can fail, with nothing gained over A.

How the selection is stored (my call, stated to the owner): the household holds **only** the selected cameras and their rules. Seeding all 14 and hiding the rest was rejected: hidden cameras would still run pipelines.

## The cards

Grouped, with contrast pairs side by side (owner approved the set, 2026-11-29). Ids of the existing eight do not change.

| Group | Card | Camera id, room | Rule | Clips | Tag |
|---|---|---|---|---|---|
| At home | Unattended fire | `demo-living`, Living room | built-in unattended fire (push, siren, escalate) | bundled + P84 manifest | Cloud-checked · escalates |
| At home | Fire, someone there | `demo-den` (new), Den | built-in "Fire or smoke (people present)" (push) | `assets/demo/fire-attended.mp4` | Softer alert |
| At home | Person fallen | `demo-hallway`, Hallway | built-in person fallen (push, escalate) | bundled + manifest | Cloud-checked · escalates |
| At home | Cat on the counter | `demo-counter`, Kitchen | custom "Cat on the kitchen counter" → bark | bundled + manifest | On-device · custom rule |
| Sounds | Baby crying | `demo-nursery`, Nursery mic | built-in baby crying | bundled + manifest | Audio |
| Sounds | Smoke alarm | `demo-smoke` (new), Upstairs landing mic | built-in smoke alarm (push) | `assets/demo/smoke-alarm.mp3` | Audio |
| Sounds | Chainsaw in the forest | `demo-chainsaw` (new), Forest mic | custom "A chainsaw is running in the forest" (push) | P53 `chainsaw-forest-p*` mp3, correct verdicts | Audio · custom rule |
| Science & outdoors | Lab bench | `demo-lab` | P84 custom | manifest | Custom rule |
| Science & outdoors | Classroom | `demo-classroom` | P84 custom | manifest | Custom rule |
| Science & outdoors | Hillside smoke | `demo-hillside` | P84 custom | manifest | Custom rule |
| Science & outdoors | Creek flooding | `demo-creek` | creek flooding custom (shared with the calm creek) | P53 `flooding-p*` correct verdicts + manifest | Custom rule |
| Science & outdoors | Creek, calm day | `demo-creek-calm` (new) | the same creek rule | P53 `flooding-n*` correct verdicts | Should stay quiet |
| Science & outdoors | Dangerous waves | `demo-waves` (new), Beach | custom "Dangerous waves" (P53 rule text) (push) | P53 `dangerous-waves-p*` correct verdicts | Custom rule |
| Science & outdoors | Calm waves | `demo-waves-calm` (new), Beach | the same waves rule | P53 `dangerous-waves-n*` correct verdicts | Should stay quiet |

Notes:
- **Contrast pairs share one rule.** The rule's `sources` lists whichever cameras of the pair are selected. The rule exists while either camera is selected.
- **Rule text is P53's, word for word** (`tools/harness/clips/custom-rules.json`) for the creek (P53 "flooding": "Water has flooded the road, or the river has burst its banks"), waves and chainsaw rules, so P53's verdicts were made on the wording the hub uses (my call, after the builder check). The creek rule replaces P84's creek text; P84's generated creek clips still fit it.
- **The P53-based visual rules (creek and waves pairs) are cloud-confirmed** (`confirmInCloud: true`), unlike the cat rule (my call, after the builder check). Curation picks clips the cloud judged correctly. With cloud confirmation, a calm clip that tricks the on-device check still does not alert, so the curation evidence matches the path the hub takes. Their tag reads "Custom rule · cloud-checked". The chainsaw rule is audio, so it always goes to the cloud.
- **The den** is a separate room from the living room, so its presence is not seeded as empty: the people in `fire-attended.mp4` make the fire "attended". It is not a quiet card: the built-in fires a lower-severity push, and the tag says so.
- **Clip curation:** a clip is used only if `docs/evidence/runs/2026-11-22-p53-custom-rules-quota.json` records a correct verdict for it (match on a positive, no match on a negative), the file is a video (or mp3 for chainsaw), and it looks right on a quick look. Then a **re-check** (before the hosted deploy, `bench:harness-chrome`): the harness runs the curated list through the app's real path (`tools/harness/src/cascade.ts`, on-device then cloud) with the seeded rule text. A clip that comes out wrong is dropped. If a calm card ends with fewer than 3 clips, or a positive card with fewer than 3, the card is dropped from the picker and the Log says why. The list lives in code (`catalog.ts`) as each camera's bundled clips. P53's own clips stay where they are. The build serves them from `assets/generated/P53/` (the plugin gains a second source directory), so git holds no second copy.
- Built-ins apply to every camera (`sources: "all"`), as today. A built-in may also fire on, say, the lab's fire. That is current behaviour and acceptable.

## The picker

Route: `/demo/cameras` (my call). It is reached from:

- "Try the demo" on sign-in: the guest sign-in and `ensureHousehold` run first (the spinner stays "Starting the demo…"), then the picker. Seeding waits for Start.
- "Restart the demo" on the mode picker: a fresh guest, then the picker.
- "Change cameras" in a demo hub (below).
- The empty demo hub's "Add the demo cameras" (P14's recovery action) opens the picker instead of re-seeding everything.

Behaviour:

- The four "At home" cards start selected on a new demo. On "Change cameras", the current selection is shown.
- Tapping a card toggles it. Each card is a real toggle (a button with `aria-pressed`, or a checkbox), reachable by keyboard.
- The main action reads "Start with N cameras" ("Apply" wording on change: "Show N cameras"). It is disabled at 0 cameras. "Select all" and "Clear" are small secondary actions.
- Above 6 selected, one muted line: "More cameras share the on-device and cloud checks, so each is checked less often." No hard limit.
- A card shows a still or poster of its first clip (a muted, paused video at its first frame, or the `poster` attribute; no new image assets are needed), the name, the rule in one plain line ("Alerts when water floods the path or the creek bursts its banks"), and its tag. Calm cards say "Should stay quiet". A card whose camera has no playable clip yet (the manifest is empty for it and there is no bundled clip) shows "Clips still generating" and can still be picked.
- Visual design: Impeccable, in the project's existing "night watch" system (`docs/design/`, `web/src/styles.css`). Groups are labelled. A laptop shows 4 columns. A phone gets 1–2 columns.

## Seeding by selection

`seedDemo(db, hid)` becomes `applyDemoSelection(db, hid, ids)`:

- First run (no marker): the settings, built-in overrides and presence from today's `seedOriginal`, for every selection. That covers built-ins, which the den or smoke cards need even without the home four.
- For each selected camera: write the source if missing, then its rule if it has one (a shared rule is created once with `sources` set to the selected cameras of its pair, and updated when the pair's selection changes).
- For each demo camera **not** selected that exists in the household: remove the source, then remove its rule, or drop the camera from a shared rule's `sources` (remove the rule when no camera of its pair is left).
- The marker (`demo-living`) no longer means "seeded", because the living room may not be selected. A settings field `demoSeeded: true` (or an equivalent doc) marks that the first-run part finished (builder's call on where).
- Non-demo sources a guest added themselves are never touched.
- Idempotent, and a second call while one runs joins it, as today.
- After applying, the app does a full load of `/hub`, because the hub loads its sources once (as `DemoEmptyHubAction` does today).
- Old guest households (seeded by P14/P84 with all eight): opening the picker shows those eight selected, and Apply trims or extends from there.

## In the hub

- **"Change cameras"** button, demo households only: one small control near the top of the hub, linking to `/demo/cameras`. It is slotted in by `HubScreen` as an optional render prop, like P84's `tileExtra`, so P83 can place it in its layout.
- **Auto-advance:** a demo card stays on a clip for **at least 20 s** (a short clip loops until then, so an 8 s positive clip gets checked more than once), then moves on to the next clip in that camera's list at the clip's end, in order, wrapping around. A camera with one clip keeps looping. Shuffle still jumps to a random other clip at once. The current clip is stored in `sessionStorage`, as P84 does.
- **The next clip plays inside the running source** (my call, after the builder check): `FileSource` swaps the `<video>` element's `src` and keeps its stream and the trigger pipeline, so no seconds are lost to a rebuild and the timeline does not show a new run every 20 s. If the captured stream cannot survive a `src` swap in Chrome, fall back to restarting the source as shuffle does, and record that in the Log. Shuffle may use the same swap.
- Cooldowns (`DEMO_COOLDOWN_SEC`, 120 s) keep a rule from firing on every clip.
- **Cloud cap** (my call, after the builder check): the browser's daily cap (500 calls, 300 frames, `web/src/inference/router/cap.ts`) is left alone. Many selected cards, especially the audio and calm cards, spend it faster. The existing P58 cap messages already explain a reached cap. The above-6 note says so too: "More cameras share the on-device and cloud checks…". The hosted check records the calls a 15-minute select-all session uses. If that exceeds about half the cap, the Log says so and the owner decides.

## Verification

1. Unit tests: the catalog (14 cards, groups, every bundled clip exists on disk), the curation (every P53 clip listed has a correct verdict in the eval run), `applyDemoSelection` (first run, add, remove, shared rule pair, old eight-camera household, non-demo source untouched), the picker (default selection, toggle, Start disabled at 0, note above 6, keyboard), auto-advance (`ended` moves to the next clip, single clip loops), and "Change cameras" shown only for guests. `npm test` in `web/` passes, plus the emulator tests (`web/test/demo.emulator.test.ts`).
2. Local dev against the emulators: Try the demo → picker → Start with a mixed selection → the hub shows exactly those cameras, and Change cameras round-trips.
3. The harness re-check of the curated clips (see "Clip curation") passes, and its run file is saved under `docs/evidence/runs/`.
4. Impeccable critique pass of the picker and the hub button, recorded in the item Log with its fixes.
5. Hosted (after the owner approves the deploy): a fresh guest. Each of the 14 cameras' rules fires at least once on a positive clip (seen in the timeline), and the calm creek and calm waves stay quiet for at least two clips each. Record the cloud calls a 15-minute select-all session uses. A card that fails is fixed by curation (drop the clip) or dropped from the picker, and noted in the Log.

## Left to the builder

- The exact clip list per card (within the curation rule), card copy, and the poster method.
- Route name, file layout under `web/src/demo/`, and where the first-run marker lives.
- Task order, beyond: catalog and seeding first, then the picker, then the hub touch and auto-advance, then the hosted check.
