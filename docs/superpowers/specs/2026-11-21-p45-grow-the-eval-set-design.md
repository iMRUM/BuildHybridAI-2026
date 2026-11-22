# P45: Grow the eval set with generated hard cases (design)

Queue item: `docs/queue/items/P45-grow-the-eval-set-generated-hard-cases.md`. Project spec §10.4 (footage generation, quota only) and §10.5 (accuracy report).

## Session instructions (carry into the plan)

- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P45` first.
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of `superpowers:writing-plans`.

## Intent and why

The harness set (`tools/harness/clips/manifest.json`, 59 clips) is too thin to trust. Most rules have 3 to 5 positives, so one clip moves recall by 20 to 25 points, and P32's choice of prompt v5 rests on that. It also lacks the traps a real home produces: a TV playing screams, appliance beeps, a person lying on the sofa, a fire shown on a screen. The Sprint 2 quota project `fbailogic26vrt-3058` pays for Veo, Gemini image and Gemini TTS generation until **Mon 2026-11-23 23:59 PT**. After that, use is billed and nothing may run on it. The owner approved generating more prompts and scenarios on the quota (2026-11-21). The bigger set feeds the accuracy report (§10.5), P46's cost/quality sweep and P47's beep filter.

## Goals

- Every rule has **at least 10 positives and 15 negatives** in `manifest.json`, and every file is listed in `tools/harness/clips/LICENSES.md`.
- New cases are **hard cases**: near-misses and traps, not easy repeats.
- **Every new clip's label is checked by the owner** (owner, 2026-11-21: review all new clips, not 20%) through a local review page. The review outcome is logged in P45's Log.
- `npm --prefix web run test:harness` passes. One cloud run over the whole set on the quota project (`npm --prefix web run harness:quota`) is logged in P45's Log, with per-rule precision and recall.

## Non-goals

- No prompt, model or threshold changes. Tuning on the bigger set is P46.
- No app (`web/src`) changes, and no new harness logic in `tools/harness/src`. That belongs to P46 and P48. A manifest field the tests already allow is fine.
- No demo assets. P04 and P51 own `assets/`.

## Anti-goals

- Labels the owner has not confirmed. A wrong label is worse than a missing clip.
- Generated media with brands, logos, readable text (except the deliberate sign/screen traps), children's faces, or real people.
- Any quota call after 2026-11-23 23:59 PT.
- Easy clips added just to reach the counts. Cross-labelling existing clips counts only when the label is meaningful for that rule.

## Constraints

- Generation runs as asset tooling outside the app (spec §10.4) with the `hearthguard-quota` gcloud configuration (as in P33). No keys or account addresses in the repo.
- Same prompt rules as P33: no brands, text, children or real people. The negative prompt is relaxed **per clip** only where a trap needs a screen or a sign (`"allowScreens": true` style flag; text only in the "no fire" sign trap).
- Audio is mono, about 6 s, mp3. Video is H.264, long side ≤ 640, no audio, ≤ 8 s. Stills are JPEG, long side ≤ 1024. Formats match `build.sh` and `build-generated.sh`, so repo size stays small.
- Harness semantics (`tools/harness/src/plan.ts`):
  - Both fire rules share one question, and the cloud answers only "is there fire or smoke" (`FIRE_DETECT`). Who is in the room is not part of the cloud answer: it comes from the clip's `unattended` field and is scored separately by the presence tally in `device.ts`. So a fire label means "fire visible and the scene matches the condition". A **positive** carries the one fire rule it shows (as now) plus a correct `unattended`. A fire-rule **negative** is a fire-free scene (a trap or an ordinary room), labelled `false` for **both** fire rules, which costs one call. Fire clips are never labelled `false` for the other fire rule: a correct "fire: yes" would be scored as a false positive.
  - Visual clips are scored only for the rules they have labels for.
  - Audio clips are asked once for all audio rules and scored against each label present. Every new audio clip carries all four audio labels.
- Labels follow each rule's `detect` text in `web/src/rules/builtins.ts`. For example, `stove-left-on` is yes only for a visible glow, bubbles, steam or flame. The builder reads those texts before writing prompts and labels.

## Approaches considered

1. **Everything from Veo.** Every case is an 8 s video; audio comes from Veo soundtracks and TTS. The clips look most like camera footage, but at about 1 to 2 min per clip with limited parallel runs, about 70 clips is several hours. That leaves little room for retries before the deadline.
2. **Veo plus stills (chosen by the owner, 2026-11-21).** Veo makes the cases where motion or sound matters: falls, people on the sofa, a person beside a fire, and every audio clip that is not speech. A Gemini image model on the quota makes stills for static scenes: hobs, candles, fireplaces, signs, night/IR and far views. Stills take seconds, so each case can get 2 to 3 variants, with the best one kept. The harness already scores `.jpg` clips; half the stove set is stills. The trade-off is that stills do not test motion or camera shake, so those cases stay on Veo.
3. Hand-sourced CC0 media (as in `build.sh`): dropped. The good free sources were used in P06 and P32, and the hard traps do not exist there.

Owner decision on labels (2026-11-21): a review page, with **all** new clips reviewed.

## Design

### Generation (`tools/clipgen`)

- `prompts.json` gains a `kind` per entry: `video` (default, as now), `audio` (Veo with `generateAudio: true`; keep the soundtrack and drop the picture), `still` (Gemini image model) or `tts` (Gemini TTS). It also gains optional `allowScreens`, `variants` (stills) and a `labels` object. The manifest and the review page take labels from this one place.
- `generate.py` grows the `audio` and `still` kinds. A small `tts.py` (or a `tts` kind in the same script, the builder's call) writes speech. Existing behaviour stays: skip outputs that exist, `--force`, `--dry-run`, offline tests with a fake curl (`generate.test.sh`).
- Model ids are confirmed against current Vertex docs before the first run. Defaults: Veo `veo-3.1-fast-generate-001` (as P33); a current Gemini image model on Vertex; `gemini-3.1-flash-tts-preview` or the current Vertex TTS model, with several prebuilt voices.
- A deadline guard: scripts that call the quota refuse to run after 2026-11-23 23:59 PT (America/Los_Angeles) unless `--i-know-its-billed` is given.
- `tools/harness/clips/build-generated.sh` builds every generated output into `clips/audio/gen-*.mp3`, `clips/visual/gen-*.mp4` and `clips/visual/gen-*.jpg`. For a "far/noisy" variant it applies the same volume-plus-pink-noise step as `build.sh`'s `noisy`, applied to a generated source.

### Target cases

The builder may swap cases of the same intent. Counts are the minimum; extras are welcome while the quota lasts.

| Rule | Now (pos/neg) | Add positives | Add negatives (generated, or a meaningful cross-label) |
|---|---|---|---|
| smoke-alarm | 4/24 | +6 Veo audio: alarm in a kitchen, a hallway, behind a closed door, under TV noise, with frying sizzle, faint/far | audio traps below |
| baby-crying | 4/24 | +6 Veo audio: crying from the next room, over a TV, fussing (not full crying), far | trap: cat yowling, toddler laughing-shrieking, TV cartoon |
| glass-breaking | 5/23 | +5 Veo audio: a dropped glass on tile, a window, a jar, a mirror, far | trap: ice clinking, cutlery dropped, ceramic plate breaking (decide label from `detect`) |
| call-for-help | 4/24 | +6 TTS in at least 4 voices, older and younger, male and female: "Help!", "I've fallen and I can't get up", "Somebody help me", "Call an ambulance"; plus far and noisy variants | traps: TTS "can you help me with the bags?" (calm), TV screams, kids screaming in play |
| unattended-fire | 7/7 | +3: pan fire on a hob with nobody there (Veo), a waste-bin fire (Veo), a toaster fire (still); `unattended: true` | fire-free traps, each labelled false for both fire rules: a fire on a TV screen (debatable, the owner decides on review), a "no fire" sign, sunset glow, an orange lamp, a red-lit room, a night/IR empty room; plus existing fire-free clips (`tree-before`, LED candles ×2, `empty-room-lights`, `red-kettle`, `tea-steam`) and new person-fallen negatives (people, no fire) cross-labelled false |
| fire-attended | 2/0 | +8: adults at a candlelit dinner, a person lighting candles, a fireplace with a person reading, a person at a lit gas hob stirring (Veo and stills); `unattended: false` | the same fire-free negatives as unattended-fire (both labels false on each), so at least 15 shared fire-free scenes |
| person-fallen | 3/1 | +7 Veo: a fall from a chair, a bathroom fall, a fall at night (IR look), a far camera, a fall with camera shake, lying motionless after a fall, an older adult on stairs (bottom) | +14: lying on the sofa, sleeping in bed, sitting on the floor stretching, push-ups, tying shoes, picking something up, a dog lying on the floor, a pile of clothes on the floor, an empty hallway; cross-label `gen-fire-attended*` = false (an adult sitting upright) |
| stove-left-on | 5/10 | +5 stills: induction zone lit, a gas flame under a pan at night, a pot boiling with nobody there, a coil glowing, lit hob controls | +5 stills: cold hob with a red reflection, cold hob under warm light, an orange pot on a cold hob, a kettle on a cold hob, a person standing at a cold hob |

Audio traps (labelled false for all four audio rules): oven timer, dishwasher end beep, generic phone ringtone, a TV drama with screams, kids screaming in play, a dog barking, a vacuum cleaner. The beeps matter most: microwave and kettle beeps → smoke-alarm is P32's one error no prompt fixed, and P47 needs them.

### Review page (`tools/clipgen/review/`)

- Owner, 2026-11-21: the page runs **on the owner's always-on Raspberry Pi** and is reachable on the home LAN, so the owner can label from any device at any time, in batches as clips land.
- `server.py` (Python 3 stdlib only, no dependencies) serves the page, the clip files and `GET/POST /api/review`. It writes verdicts atomically to `review.json` next to it. It binds `0.0.0.0:8790` (other Pi ports are taken). There is no login: it is LAN only and holds only synthetic clips and labels. Nothing is exposed to the internet.
- For each clip the page shows the picture, video or audio player, its prompt and its proposed labels per rule. It has three buttons, **Keep**, **Wrong** and **Unusable** (artifacts, a brand, text or a face that should not be there), plus a note field. Filters: unreviewed first, and per batch. A summary line shows reviewed / total.
- It runs as a systemd **user** service on the Pi (linger is on), with restart on failure, so it survives reboots.
- `tools/clipgen/review/sync.sh push` rsyncs the page, `server.py`, a `queue.json` (clip id, file, kind, prompt, proposed labels, batch) and the built clips to the Pi, then (re)starts the service. `sync.sh pull` copies `review.json` back into `tools/clipgen/review/review.json`, which is committed (clip id, verdict, note, time). The Pi's address, user and key come from env vars (`REVIEW_HOST`, `REVIEW_USER`, `REVIEW_KEY`, defaults unset) and are never written to the repo, which goes public. Auth uses a dedicated SSH key, `~/.ssh/hearthguard_pi`. Passwords never appear in scripts or the repo.
- A clip reaches the manifest only with a **Keep** verdict. A **Wrong** clip is relabelled per the owner's note and goes back on the page, or is dropped. **Unusable** clips are regenerated with a new seed (until the Mon 09:00 PT cutoff) or dropped. P45's Log records the counts (kept, relabelled, dropped).
- Batches: audio and TTS, then stills, then Veo videos. The owner is told when each batch is on the Pi. The last regeneration is Mon 2026-11-23 09:00 PT, and the quota cloud run comes right after the final batch is reviewed.

### Manifest and licences

- New entries use ids `gen-<name>`, a `note` starting "synthetic (<model>)", `room`, `unattended`, and `frames` for videos (as now). The fire labels follow the shared-question rule above.
- Cross-labels are added to existing entries only where meaningful (the table above).
- `LICENSES.md` lists every new file as synthetic test footage with the model id and generation date. `tools/clipgen/README.md` documents the new kinds and the review step.

### Verification

1. `bash tools/clipgen/generate.test.sh` (offline) and `npm --prefix web run test:harness` pass.
2. A count check (script or test) prints positives and negatives per rule and fails below 10/15.
3. The owner reviews every new clip on the review page.
4. One cloud run on the quota project over the whole set (all rules, 1 repeat at least; 3 if time allows), with its precision/recall table and cost pasted into P45's Log, before the deadline.

## Left to the builder

- Exact prompts, seeds, voices and which cases are video vs still, within the table's intent.
- Whether TTS is its own script or a kind in `generate.py`.
- How the review page is served, and its look (plain is fine).
- Whether failed or unusable generations are retried with a new seed or dropped, as long as the counts are met. Overgenerate by about 30% up front, so clips marked Wrong or Unusable rarely need a second round.
- Baby-crying audio (builder's call, recorded here): the Veo prompt shows an empty nursery doorway or hallway, with crying from off-screen; the picture is thrown away. If Veo blocks it, fill the gap with harder variants of the existing CC baby clips (behind a door, under TV noise, far), built in `build.sh` style and labelled as derived in `LICENSES.md`.

## Order (deadline first)

Generation runs on the quota, so it starts first and runs in the background while the review page and manifest work are built: audio and TTS (fast), then stills, then Veo videos (slowest, longest queue). The owner's review and the quota cloud run both have to finish before **Mon 2026-11-23 23:59 PT**. The cloud run should come no later than Monday morning PT, so there is time to rerun.
