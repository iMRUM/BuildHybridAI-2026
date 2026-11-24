# P70 — Live outdoor footage eval (recorded on the Pi, labelled on the quota)

Status lives in the index (`../README.md`), not here.

## Why

P53 showed custom rules generalise beyond the home, but only on generated clips. Real footage recorded from public live cameras (bird nests, beehives, beaches, waterholes, rivers and other open environmental sources) makes that claim much stronger for the README and Devpost. The Sprint 2 quota is free only until **Mon 2026-11-23 23:59 PT**, so the Pi should record many streams at the same time and label each clip on the quota as soon as it is cut (record, cut and label run as a pipeline, not one after another), using as much of the quota as possible before it ends.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.2 (custom rules), §10.4 (quota work), §10.5 (accuracy report)
- P53's item and Log (custom-rule scoring, the per-rule table, the Pi loop), its spec `docs/superpowers/specs/2026-11-21-p53-custom-rule-eval-beyond-home-design.md`
- `tools/clipgen/review/sync.sh`, `tools/harness/clips/custom-rules.json`, `tools/harness/README.md` "Clips"
- `docs/firebase.md` "Quota project"
- Standing constraint: no unlicensed third-party media in the public repo

## Decided

- Owner, 2026-11-22: record real live footage from nests, hives, beaches and other open environmental sources on the RPi, and use the quota for labelling, as simultaneously as possible with the quota we have.
- Owner, 2026-11-22: at least 8 custom rules, not 4.
- Recording and raw footage stay on the Pi (laptop disk is nearly full); only kept, license-cleared clips come back to the repo.
- P53's Pi generation loop runs until Mon 2026-11-23 09:00 PT on the same Pi and quota: share it, do not stop it.
- Owner, 2026-11-22: live clips go in their own folder `tools/harness/liveclips/` with their own manifest and `LICENSES.md`, so P70 never edits `tools/harness/clips/` (P45's files). The harness reads the extra manifest.

## Open question

Which streams are usable: US federal (NPS, USGS, NOAA) footage is public domain and some cams are CC-licensed; clips from other streams could be scored only, kept on the Pi and never committed. How are clips labelled: a stronger Gemini model on the quota as the oracle with an owner-checked sample, or all checked by the owner as in P45? How many streams can the Pi record at once beside P53's loop, and what request rate does the quota allow?

## Done when

- The Pi records at least 8 public live streams at once, covering at least 8 custom rules beyond the home (e.g. nest occupied, bees active at the hive entrance, dangerous waves, animal at the waterhole, river in flood).
- Clips are cut and labelled on the quota right after capture, all before the quota deadline (a guard stops it there).
- Labels are checked as decided in the brainstorm; each scored clip has a recorded license status, and only cleared clips are committed.
- One quota cloud run over the live clips is logged here, with a per-rule precision/recall table beside P53's.
- `npm --prefix web run test:harness` passes.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-22: added by `/add --turbo` (owner: record real live footage from nests, hives, beaches and other open environmental sources on the RPi and use the quota for labelling, as simultaneously as possible; at least 8 rules). No deps: P53's custom-rule scoring and the Pi pipeline are on master. Placed after P53, ahead of P69, because the quota ends Mon 2026-11-23 23:59 PT.
- 2026-11-22: touches changed from `tools/harness/clips` to `tools/harness/liveclips` (owner): a separate clip folder and manifest, so P70 does not overlap P45 (WIP) and can start before the quota ends.
- 2026-11-22: in progress (session `1e9fc8da-7755-4121-bb12-0fcadd77dcaf`). Spec `docs/superpowers/specs/2026-11-22-p70-live-outdoor-footage-eval-design.md`, plan `docs/superpowers/plans/2026-11-22-p70-live-outdoor-footage-eval.md`. Owner: oracle labels + owner-checked sample and disagreements; keep P53's 09:00 PT revoke (P70 Pi cutoff Mon 08:45 PT); review Sun night + Mon morning; YouTube cams allowed. Since 18:44 UTC the Pi records 21 public live streams (10 rules: bird-on-nest, animal-at-waterhole, bees-at-hive, people-on-beach, boat-in-view, bird-at-feeder, bear-in-river, snow-or-rain, night-scene, birdsong), cuts clips and labels each with gemini-3.1-pro-preview on the quota within minutes; review page on the Pi at port 8791. Only the USGS Kilauea stream is public domain; all others are scored only.
- 2026-11-23: fixes on the live Pi: oracle token refresh on 401 (490 clips had failed on expired tokens; retried), network errors retried with backoff, a stalled ffmpeg restarted (feeder-ohio, waterhole-lentorre and the USGS cam had hung since 18:44 UTC; recording again 05:49 UTC); harness dev server now serves liveclips. Dry run (Sun 21:30 PT, gemini-3.5-flash-lite, cloud prompt v5, 1 repeat): 682 rows over 662 live clips, 0 errors, $0.74, `docs/evidence/runs/2026-11-23-p70-dryrun-quota.json`. Before owner review: night 100/100 %, people-on-beach 96/80, animal-at-waterhole 88/77, bird-at-feeder 85/93, bees 88/50, snow-or-rain 90/30, bear 73/90, boat 69/83, bird-on-nest 65/93, birdsong 45/90 (precision/recall). 144 disagreements pushed to the review page as flags; 1075 sampled entries.
- 2026-11-23: owner: the 21 YouTube streams stay as Pi-only evaluation, never published; live clips go to Drive (`tools/drive-upload/upload.sh` now copies `~/hearthguard-live/clips` to `raw/hearthguard-live/clips`, master f5adf28). Added free-license sources beside them, labelled by the same running labeller as soon as each clip lands: `livecap.archive` (Wikimedia Commons videos per rule, PD/CC0/CC BY/CC BY-SA only, many NPS/USGS/FWS uploads; 480p transcodes downloaded one at a time with curl, since upload.wikimedia.org answers 429 to bursts and to Python/ffmpeg clients) and `livecap.stills` (27 public-domain still cams: 11 NPS air-quality, 8 USGS HVO, 8 NOAA NDBC buoys, polled every 2 min, one still clip per new image). Units `hearthguard-live-archive`, `hearthguard-live-stills`; same 08:45 PT cutoff.
- 2026-11-23: owner: all stop times move to Mon 2026-11-23 midnight PT. `LIVECAP_STOP_AT` 23:59 PT, the label unit's backup revoke 00:00 PT, and P53's `AUTOGEN_STOP_AT` (which revokes the quota login) 23:59 PT; deployed to the Pi and all units restarted. Owner: hackathon-allowed sources come first. `common.allowed` = a free license and not fetched from YouTube; `label.pick_batch` labels unallowed clips only when no allowed clip is waiting, and `fetch.cleared` never commits a YouTube clip, even a public-domain one (the USGS Kilauea cam was on YouTube; the two uncommitted Kilauea clips were removed from `tools/harness/liveclips`). Unallowed clips may still go to Drive. 64 livecap tests pass.
- 2026-11-24: done (session `edc88d1d-7367-4720-9136-dc80fb68d1f6`, resumed after the quota closed). Pi: every unit stopped at its cutoff (Sun 23:58 PT), the quota login revoked there; 3,796 clips cut, 3,793 labelled by the oracle (gemini-3.1-pro-preview), 3 failed. Final run: `docs/evidence/runs/2026-11-23-p70-final-quota.json` (runs a, b, c merged; gemini-3.5-flash-lite, cloud prompt v5, 1 repeat, threshold 0.5; 682 rows over 665 clips, 0 errors, 1906 calls, $1.48 over the three runs). Owner review (owner chose flags only): all 139 disagreements plus 31 sampled clips, 181 verdicts (145 Keep, 35 Wrong, 1 Unusable), saved as `docs/evidence/runs/2026-11-24-p70-owner-review.json`. New `tools/livecap/livecap/score.py` rescores the saved run offline with those verdicts, as `fetch` applies them (176 run clips reviewed, labels flipped on 33, 3 dropped), and `--apply` wrote the corrections into both liveclips manifests (4 committed and 29 local entries changed; 3 dropped, one committed mp3 removed with its license line). Committed clips are free-license and not from YouTube; the rest are scored only.

  **README / Devpost table** (app column, owner-corrected labels; `python3 -m livecap.score` from `tools/livecap`):

  | rule | TP | FP | FN | TN | precision | recall | p50 | p95 | errors | threshold | $ | $/correct | committed | scored-only | note |
  |---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
  | bird-on-nest | 30 | 10 | 1 | 28 | 75% | 97% | 1.8 s | 3.2 s | 0 | 0.5 | $0.0816 | $0.00141 | 22 | 47 |  |
  | birdsong | 8 | 3 | 33 | 25 | 73% | 20% | 1.8 s | 2.8 s | 0 | 0.5 | $0.0197 | $0.00060 | 26 | 43 |  |
  | night-scene | 30 | 0 | 0 | 39 | 100% | 100% | 1.6 s | 2.7 s | 0 | 0.5 | $0.0814 | $0.00118 | 5 | 64 |  |
  | snow-or-rain | 9 | 0 | 20 | 40 | 100% | 31% | 1.7 s | 2.8 s | 0 | 0.5 | $0.0805 | $0.00164 | 30 | 39 |  |
  | people-on-beach | 23 | 2 | 4 | 41 | 92% | 85% | 1.5 s | 2.8 s | 0 | 0.5 | $0.0823 | $0.00129 | 0 | 70 |  |
  | bear-in-river | 25 | 11 | 4 | 12 | 69% | 86% | 1.7 s | 2.5 s | 0 | 0.5 | $0.0616 | $0.00167 | 0 | 52 |  |
  | bees-at-hive | 15 | 2 | 8 | 45 | 88% | 65% | 1.9 s | 3.6 s | 0 | 0.5 | $0.0824 | $0.00137 | 0 | 70 |  |
  | bird-at-feeder | 30 | 2 | 0 | 38 | 94% | 100% | 1.6 s | 2.4 s | 0 | 0.5 | $0.0826 | $0.00122 | 0 | 70 |  |
  | boat-in-view | 27 | 14 | 1 | 28 | 66% | 96% | 1.5 s | 2.2 s | 0 | 0.5 | $0.0831 | $0.00151 | 0 | 70 |  |
  | animal-at-waterhole | 24 | 4 | 5 | 36 | 86% | 83% | 1.5 s | 2.6 s | 0 | 0.5 | $0.0816 | $0.00136 | 0 | 69 |  |

  Birdsong's low recall is the app's audio trigger, not the cloud: the trigger fired on only 13 of 69 birdsong clips, and the app never asks the cloud when it does not fire. Cloud alone on the same clips: TP 38, FP 14, FN 3, TN 14 (73 % precision, 93 % recall). snow-or-rain misses light snow and rain the oracle saw (visual, cloud side). Beside P53 (generated clips: 6 of 8 rules at 73 % precision or better, 7 of 8 at 92 % recall or better), real footage is harder: 8 of 10 rules reach 73 % precision or better, 3 of 10 reach 90 % precision with 85 % recall (night-scene, bird-at-feeder, people-on-beach), and boat-in-view and bear-in-river over-fire (66 %, 69 % precision).

  Tests: `npm --prefix web run test:harness` 152 passed + 1 skipped; `python3 -m unittest discover -s tools/livecap -p 'test_*.py'` 71 passed. Spec `docs/superpowers/specs/2026-11-22-p70-live-outdoor-footage-eval-design.md`, plan `docs/superpowers/plans/2026-11-22-p70-live-outdoor-footage-eval.md`.
