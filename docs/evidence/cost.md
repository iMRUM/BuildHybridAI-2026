# Cost per judge session and per household-day (P50)

Measured 2026-11-22 on the Sprint 2 quota project (`fbailogic26vrt-3058.web.app`, a `build:quota` hosting deploy of the P50 branch), in Chrome 157 on the hub laptop, with the cost ledger added in P50 (`web/src/inference/cost/ledger.ts`; `?costlog=1`, `hearthguardCost.summary()` in the console). Every call went through Firebase AI Logic with App Check, as the judged app makes it. Token counts are the API's `usageMetadata`; dollars use `web/src/inference/cost/prices.ts` (Gemini Standard, checked 2026-11-21).

## The session

What a judge would do with today's app (the Try-the-demo household, P14, is not built yet):

1. Continue as guest, open the hub.
2. Add bundled clips as file sources: unattended fire (Kitchen), a fall (Living room), a baby crying (Nursery), a smoke alarm (Hallway).
3. Ask "Anything happen in the kitchen?", refresh the away digest, and write "Bark if the cat gets on the kitchen counter" with the rule writer.
4. Hear one critical alert read aloud (TTS), stop the siren.

Run once with Nano and once with `?nano=off` and cloud vision allowed. The clips loop for as long as they stay added, which is what a judge's tab does.

## Results

| | with Nano | without Nano (cloud vision) |
|---|---|---|
| Wall time measured | 3.7 min | 1.5 min |
| Cloud calls | 28 | 32 |
| Busiest minute | 12 cloud calls | 16 cloud calls |
| **$ for the session** | **$0.016** | **$0.020** (1.5 min) |
| $ per minute while clips loop | about $0.004 | about $0.013 |

Per kind (one call):

| kind | with Nano | without Nano | $ per call |
|---|---|---|---|
| visual confirmation (1 frame, fire) | 2 calls | – | $0.00055 |
| cloud vision frame | – | 18 calls | $0.00068 |
| audio check (all audio rules, 5 s clip) | 25 calls | 10 calls | $0.00050 |
| spoken alert (TTS) | 1 call | 1 call | $0.0005–0.0008 † |
| Ask / digest / rule writer | 3 calls on device, $0 | 3 calls, $0.00026–0.00038 each | |

† TTS model `gemini-3.8-flash-lite-tts` since P95 (2026-11-29; the earlier `gemini-3.1-flash-tts-preview` shut down on 2026-11-17). Price from aistudio.google.com/docs/models/gemini-3.8-flash-lite-tts: $0.50 in, $6.00 audio out per 1M tokens (Standard, through 2026-12-31; $1.00 / $12.00 from 2027-01-01), 25 audio tokens per second; a 4-5 s alert is about 12 tokens in and 90-125 out. One spoken alert costs about as much as one audio check. The measured session totals above were taken with the old model's price ($0.0018-0.0025 per alert), so they are slightly high. Phrases are cached per text in IndexedDB, so repeats are free.

What drives cost:

- **Looping audio clips.** Each loop of a demo sound raises a trigger, and every trigger is a cloud call, even while the rule's cooldown will drop the event (`web/src/inference/router/audio.ts` checks the cooldown only after the call). Two looping mics send about 12 calls a minute. Queued as new work.
- **Cloud vision without Nano.** One frame every 10 s per camera (spec §5.3): 12 frames a minute with two cameras.
- Text assistants on Nano are free; in the cloud they are the cheapest calls.

## Per household per day

- **With Nano, a real home and no events:** zero cloud calls. Frames go to the cloud only after a device match, audio only after a trigger.
- **A demo tab left open:** clips loop, so spend runs at the rates above until the browser's daily cap stops it. Ceiling per browser per day at the proposed caps (below): 300 vision frames ($0.20) + 100 spoken alerts (the speech cache's own daily cap, $0.08) + 400 audio checks ($0.20) = **about $0.48**. At today's caps (500 calls) it is about $0.55.
- The cap is per browser (localStorage). A new profile resets it, so the project-level limits below are what bound everyone together.

## The cap stops a forgotten tab

Checked on the same no-Nano tab with all four clips looping: with this browser's count set to 495 of the 500 default, it reached 500 and then made **no further cloud calls** in the next minute, and Ask showed "Daily cloud limit reached on this device. Try again tomorrow." The count tracks attempts, so calls that fail (and are not billed) count too: the cap errs on the side of spending less.

One rough edge: at the cap, camera tiles say "Cloud didn't answer" rather than naming the limit (queued as new work).

## Proposed limits

| limit | value | why |
|---|---|---|
| `cloud_daily_calls` (Remote Config, per browser) | 800 | 10x a 5-minute no-Nano judge session (16 calls/min x 5) |
| `cloud_daily_frames` (Remote Config, per browser) | 300 (unchanged) | 25 minutes of cloud vision with two cameras; a session uses about 60 |
| `cloud_enabled` | true | the owner's off switch, no deploy needed; open tabs re-read it every 15 minutes |
| AI Logic per-user rate limit | 50 requests/min (from 100) | 3x the busiest measured minute (16) |
| Gemini API generate-content requests per day (project) | 10,000 (proposed 2,000; owner raised it after review) | about $7 a day at the worst measured mix ($0.0007 a call). At 2,000, two or three forgotten demo tabs (800 calls each) could exhaust it and block every judge until midnight PT; 10,000 allows about 12 such tabs, with the budget alerts as the backstop |
| Budget alert "hearthguard" | ₪30/month, alerts at 25/50/90/100% | adds 25% so the owner hears at about $2 |

## Set on `hearthguard-2026` (owner accepted 2026-11-22)

Each value was read back after it was set:

| limit | how it was set | read back |
|---|---|---|
| Remote Config `cloud_daily_calls` 800, `cloud_daily_frames` 300, `cloud_enabled` true | `firebase deploy --only remoteconfig --project hearthguard-2026` | `remoteconfig:get`: 800 / 300 / true (model and prompt version unchanged) |
| AI Logic per-user rate limit 50/min | Cloud console, Firebase AI Logic API, "Generate content requests per minute per project per user per region", all 43 regions, 100 → 50 | table shows 50 in all 43 regions. The `(default)` row stays 100 (the AI Logic docs say it does not apply). Bidi (Live API) rows stay 100: the app does not use the Live API |
| Gemini API daily requests 10,000 | Cloud console, Gemini API, "Request limit per model per day for a project", model `gemini-3.5-flash-lite`: 150,000 → 2,000, then raised to 10,000 after the final review (owner's choice) | table shows 10,000 |
| Budget alert "hearthguard" ₪30/month | Billing, Budgets & caps, added a 25% threshold (₪7.50) | "50%, 90%, 100%, and 25%" (spend this month ₪2.34) |

Notes:

- The daily row changed is the tier-1 one (other rows are labelled free tier, tier 2 and tier 3). If the project moves to a higher tier, set that tier's row too.
- TTS (`gemini-3.8-flash-lite-tts` since P95; `gemini-3.1-flash-tts-preview` when this was written) has its own per-model daily row, left unchanged; it is bounded by the per-user rate limit, the browser call cap and the speech cache's 100 a day.
- The new Remote Config keys take effect once this branch is deployed to `hearthguard-2026`; the app there today ignores them. The cap check above ran on the quota build of the same code.
- Billing now offers spend caps that pause services when a budget is exceeded. Not set: pausing would take the judged app down (spec anti-goal), and the limits above already bound spend.

Raw ledgers: `docs/evidence/runs/cost-2026-11-22.json`.
