# P53: Custom-rule eval beyond the home (design)

Queue item: `docs/queue/items/P53-custom-rule-eval-beyond-the-home-generated.md`. Project spec §5.2 (custom rules), §10.4 (generation, quota only), §10.5 (accuracy report). Builds on P45's pipeline: `docs/superpowers/specs/2026-11-21-p45-grow-the-eval-set-design.md`.

## Session instructions (carry into the plan)

- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P53` first.
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute docs/superpowers/specs/2026-11-21-p53-custom-rule-eval-beyond-home-design.md` in place of `superpowers:writing-plans`.

## Intent and why

A Hearthguard custom rule is one plain-English sentence ("cat on the kitchen counter"). The owner wants evidence that the same hybrid check generalises well beyond home safety, to field and science monitoring: sea-turtle hatchlings, dangerous waves, wildfire smoke and more. A scored eval of such rules on generated scenes is a strong judging story for the README and Devpost (§10.5). The Sprint 2 quota (`fbailogic26vrt-3058`) pays for Veo, Gemini image and TTS only until **Mon 2026-11-23 23:59 PT**, and the owner's always-on LAN Pi can generate unattended until then (owner: as many examples as possible, for as long as the Pi's storage allows).

## Goals

- At least **6** custom rules beyond the home in the scored set, each with **≥ 10 positives and ≥ 15 negatives**, generated on the Pi on the quota before the deadline.
- The harness scores custom rules (cloud and on-device modes); `npm --prefix web run test:harness` passes.
- One quota cloud run over the custom rules, logged in P53's Log with a per-rule precision/recall table ready to paste into the README and Devpost.

## Non-goals

- No app changes (`web/src`): no prompt, model or threshold changes. The eval measures the app as a user would use it. Custom rules use `DEFAULT_THRESHOLD` and the current cloud prompt version.
- No changes to built-in rule scoring, prompts or labels.
- Writing the README/Devpost accuracy section itself (the accuracy-report work owns that). P53 delivers the table in its Log, formatted to paste.

## Anti-goals

- Generated media with brands, logos, readable text or real/recognisable people.
- Any quota call after 2026-11-23 23:59 PT (the P45 deadline guard stays on).
- Easy repeats padding the counts: negatives are hard lookalikes, as in P45.
- A Pi credential that outlives the cutoff, or any credential, address or account in the repo.

## Constraints

- Generation is asset tooling outside the app (§10.4). Pi address/user/key come from `REVIEW_HOST`, `REVIEW_USER`, `REVIEW_KEY` env vars, never the repo. Raw outputs stay on the Pi; only clips in the scored set come back.
- Clip formats as P45: audio mono ~6 s mp3; video H.264, long side ≤ 640, ≤ 8 s, no audio; stills JPEG, long side ≤ 1024.
- Every file in the scored set is listed in `tools/harness/clips/LICENSES.md` as synthetic, with model id and date.
- The cloud prompt frames every source as a "home-safety camera"/"microphone" in a room. That is kept (it is what the app sends). Clips set `room` to the scene ("Beach", "Crop field", "Greenhouse", "Forest").
- P46 also touches `tools/harness/src`. Keep the harness change small and additive to ease merging.

## Approaches considered

How the harness learns about custom rules:

1. **A rule file next to the manifest (chosen by the owner, 2026-11-21).** `tools/harness/clips/custom-rules.json` holds each rule's `{id, name, modality, detect}`, shaped like the app's `CustomRule`. One source of truth for the detect text, as a user creates it.
2. Detect text on each manifest entry: no new file, but the sentence is duplicated across 30+ clips, and a typo silently becomes a different rule. Dropped.
3. A separate harness page and manifest: duplicates run/score/report code and collides more with P46. Dropped.

Label checking (owner, 2026-11-21): **a random sample plus disagreements**, not every clip (volume is 4-5× P45's).

## Design

### The rules

Eight rules, so at least six survive if some fail to generate cleanly (owner approved, 2026-11-21). The builder writes the final detect sentences as a user would type them.

| id | modality | detect (gist) | hard negatives |
|---|---|---|---|
| `turtle-hatched` | visual | Sea-turtle hatchlings are emerging from or crawling away from a nest in the sand | undisturbed nest, crabs on sand, footprints/tracks, one adult turtle |
| `dangerous-waves` | visual | Waves near the beach are large and dangerous | calm sea, moderate surf, wet sand after a wave |
| `wildfire-smoke` | visual | Smoke from a wildfire is rising from a hillside or forest | fog, low cloud, dust, sunset haze |
| `animal-in-field` | visual | A large animal such as a deer or wild boar is in the crop field | empty field, scarecrow, hay bales |
| `flooding` | visual | Water has flooded the road, or a river has burst its banks | wet road, puddles, high but contained river |
| `plants-wilting` | visual | The greenhouse plants are wilting | healthy plants, plants in shade, naturally drooping species |
| `chainsaw-forest` | audio | A chainsaw is running in the forest | wind, rain, a motorbike, birdsong |
| `frogs-calling` | audio | Frogs are calling | crickets, birds, rain on leaves |

### Harness (`tools/harness`)

- `clips/custom-rules.json`: `{"rules": [{id, name, modality, detect}]}`. Loaded by `main.ts`, validated (unique ids, no clash with built-in ids, modality visual|audio, non-empty detect) and turned into `CustomRule` objects (`kind: "custom"`, defaults for the fields the verifier ignores).
- Known rule ids for `validateManifest` = built-ins + custom.
- `plan.ts`: custom visual rules are asked as their own question, like `OTHER_VISUAL_RULES`. Custom audio rules are asked in **one call of their own per clip**, separate from the built-in audio call, so built-in prompts and scores are unchanged. A clip gets the custom audio call only if it has a custom audio label.
- The rule checkboxes list custom rules too (off by default for built-in runs; a "custom rules" toggle or preset selects them all). The existing stats, markdown report and cost estimate work unchanged per rule id.
- On-device mode: `buildQuestions` already accepts any `Rule`, so custom visual rules go through the same path. An on-device run is free (Nano on the laptop) and can run after the deadline; its table goes in the Log as a second column if time allows.
- Tests (vitest, offline): rule-file validation; manifest accepts custom ids and rejects unknown ones; `planJobs` makes one job per custom visual label and a separate audio call for custom audio labels; built-in planning output is unchanged for the existing manifest (snapshot or count check).
- A count check (test, active): every rule in `custom-rules.json` that is in the scored set has ≥ 10/15; rules that fail to reach it are removed from `custom-rules.json` with a Log note, and at least 6 must remain.

### Generation (`tools/clipgen`, on the Pi)

- New `prompts.json` entries with batches `p53-still`, `p53-video`, `p53-audio`, ids `p53-<rule>-<case>`, `labels` with the one custom rule id, `room`. Prompts follow P45's style (no brands, text, people's faces; realistic, unbranded). Labels are by construction: a positive prompt shows the event, a negative shows a lookalike.
- **Round 1 (floor):** overgenerate to about 14 positives and 20 negatives per rule. Stills (with `variants`) for static scenes; Veo video where motion matters (waves, crawling hatchlings, drifting smoke, flowing water, an animal moving); Veo `audio` kind for the two audio rules (no TTS). Order: stills and audio first (fast), then video.
- **Round 2 (extras):** more variants per rule (new seeds and scene variations) until Mon 2026-11-23 09:00 PT or the Pi drops below ~5 GB free, whichever is first. The scored set takes at most about 25 positives and 35 negatives per rule (builder's call on the exact cap; at current sizes, about 110 KB per video, 40 KB per still and 50 KB per audio clip, that is roughly 40 MB in plain git, acceptable without LFS); the rest stays on the Pi as a reserve.
- **The Pi runs autonomously; the laptop may be off (owner, 2026-11-21).** This replaces P45's "1-hour tokens pushed from the laptop" rule for P53:
  - The owner runs, once, over SSH: `gcloud auth login --no-launch-browser` for the quota lab account under a dedicated `hearthguard-quota` gcloud configuration on the Pi (project `fbailogic26vrt-3058`). The builder installs gcloud on the Pi first if missing, and gives the owner the exact command.
  - A Pi-side loop (a systemd user service, survives reboots) runs the P53 batches: round 1, then round 2 scene variations. Each request gets its token from `gcloud auth print-access-token --configuration hearthguard-quota` (via `CLIPGEN_TOKEN_CMD`), so scripts still only see 1-hour tokens.
  - At **Mon 2026-11-23 09:00 PT**, or when free disk drops below ~5 GB, the loop stops, and at the cutoff it runs `gcloud auth revoke` for that account and disables itself. The deadline guard (23:59 PT) stays as a second stop. The owner removes the Pi's access in the lab account's Google security settings afterwards as a backstop.
  - The loop also rebuilds review copies and `queue.json` after each batch, so the owner can review from the page without the laptop.
- **Distinct scenes:** as in P45, at most one kept clip per scene prompt counts (best still variant). Round 2 writes new scene variations (new prompts), not reseeds of the same prompt, so the floor needs about 34 distinct prompts per rule (builder's call, recorded).
- Model ids as P45 (`veo-3.1-fast-generate-001`, `gemini-2.5-flash-image`), confirmed still current before the first run.

### Label check: sample plus disagreements

- Every P53 clip gets a `sampled` flag in `queue.json`: a seeded random 25% per rule (at least 4 per rule, positives and negatives both represented). The review page shows sampled clips first and can filter "P53 sample". The owner reviews them with the existing Keep / Wrong / Unusable buttons.
- Sampled clips still unreviewed at cloud-run time count as trusted; the Log reports the sample actually reviewed (builder's call, recorded). The run never waits on review.
- Unsampled clips enter the scored set with their constructed labels ("trusted"). Any clip marked Wrong or Unusable is relabelled per the note or dropped, sampled or not.
- After the cloud run, every **disagreement** (the model's verdict differs from the label) is put on the page (`sampled` or a `disagreement` flag). The owner reviews those; a confirmed Wrong label is fixed and the table recomputed from the same run's results (no new call needed for a relabel; dropped clips leave the table). If drops take a rule below 10/15, it is topped up from the Pi reserve with a small extra quota run before the deadline; if there is no time, it stays in the table marked "n below floor" (builder's call, recorded).
- The P53 Log records: generated, sampled, kept/relabelled/dropped in the sample, disagreements reviewed and their outcomes, and the sample's label-error rate (the honest caveat for the README).
- `apply_review.py` (or a P53 sibling, builder's call) moves P53 clips into the manifest by this rule: sampled → needs Keep; unsampled → in unless marked Wrong/Unusable. `sync.sh fetch` fetches those files too. P45's keep-only rule for its own clips is unchanged. `LICENSES.md` gains a "Generated (P53)" section.

### Cloud run and report

- `npm --prefix web run harness:quota`, custom rules selected, 1 repeat (3 if time allows), before the deadline; then the disagreement review; then the final per-rule table (TP/FP/FN/TN, precision, recall, n, cost, model, prompt version) pasted into P53's Log in README-ready markdown, with the label-check caveat.

## Order (deadline first)

1. Rule file + prompts for round 1 written and committed; generation starts on the Pi (stills and audio first) as early as possible, while the harness change is built and tested.
2. Batches land → build review copies → sampled clips on the page; owner reviews as they land.
3. Round 2 runs in the background until the cutoff.
4. Apply the review, cloud run on the quota (no later than Mon morning PT, leaving time to rerun), disagreement review, final table.

## Left to the builder

- Exact detect sentences, prompts, seeds, which cases are stills vs video, and the per-rule cap.
- The Pi-side round 2 loop (or repeated `sync.sh gen` calls), within the cutoff, disk floor and token rules.
- Whether the sample/trusted logic extends `apply_review.py` or is a P53 sibling script.
- How custom rules are selected in the harness UI.
- Dropping a rule that cannot reach 10/15 (with a Log note), as long as ≥ 6 remain.
