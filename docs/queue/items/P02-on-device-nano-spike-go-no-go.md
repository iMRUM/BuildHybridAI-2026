# P02 — On-device Nano spike (go/no-go)

Status lives in the index (`../README.md`), not here.

## Why

This is the biggest technical risk in the project. If on-device inference with image input does not work on the hub, there is no hybrid story. It must be settled by the end of day 2 (2026-11-19).

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §3 (on-device limits, demo hardware, fallback hub)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.3 (inference router)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §7 (Nano download, gate)
- Chrome doc: developer.chrome.com/docs/ai/firebase-ai-logic
- Firebase docs: firebase.google.com/docs/ai-logic/hybrid/web/get-started

## Decided

- Throwaway spike. Its code is not kept in the app.
- Hub: Linux laptop with Chrome 157; fallback is Chrome on the owner's Windows machine.
- Disk: Chrome needs about 22 GB free; the laptop had 26 GB on 2026-11-17.

## Open question

Does Firebase AI Logic `ONLY_ON_DEVICE` accept a webcam JPEG with a JSON-schema response on this laptop? How long does each call take, and how good are the answers for fire, a person, and a cat?

## Done when

- A recorded run (screenshot or log in the item Log) shows Nano answering about a live webcam frame with valid JSON, through Firebase AI Logic.
- Measured latency is logged: cold call, warm median, and p95.
- A short note covers quality on sample frames (fire, person present, cat on counter), plus any Chrome flags or setup needed.
- Or, if it fails: a documented switch to the Windows hub, with the same measurements taken there.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

### 2026-11-17 — GO on the Linux hub

**Verdict: GO.** Firebase AI Logic `InferenceMode.ONLY_ON_DEVICE` answers about a live webcam JPEG with schema-valid JSON on the Linux laptop. No Windows fallback needed.

- **Spec / plan:** `docs/superpowers/specs/2026-11-17-p02-nano-spike-design.md`, `docs/superpowers/plans/2026-11-17-p02-nano-spike.md`. Spike: `spikes/nano` (throwaway; README has run steps).
- **Setup:** Chrome 157.0.8103.78, Linux. `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input` was already Enabled. `LanguageModel.availability({expectedInputs:[image,text]})` → `available`; no download needed. Installed model: `OptGuideOnDeviceModel` **2025.8.8.1141, BaseModel `v3Nano`** (~4.3 GB), not "Nano 4" — Chrome had not updated it. Runs on the RTX 4060 (on_device_model utility process, 3.3 GB VRAM, ~77 % GPU util during calls). Disk free: 53 GB.
- **Call shape:** one 640-px-wide JPEG (q 0.85) + numbered 3-rule prompt (1 fire/flames/smoke, 2 person present, 3 cat on kitchen counter) → `responseConstraint` JSON schema array `{ruleId, match, confidence, personPresent, note}`.
- **Validity:** 21/21 on a synthetic frame, 21/21 on the live webcam, 12/12 on the scene frames — **54/54 valid JSON**.
- **Latency** (each call; the SDK creates a fresh Prompt API session per call, so this includes session setup + image encode):

  | Run | n | cold (1st call) | warm median | warm p95 |
  |---|---|---|---|---|
  | Synthetic frame, first call since Chrome start | 21 | 10 041 ms | 5 002 ms | 6 451 ms |
  | Live webcam, person in frame (page reloaded) | 21 | 6 582 ms | 6 344 ms | 6 752 ms |
  | Scene runs (12 calls) | — | — | range 4 733–7 494 ms | — |

  Evidence: screenshot of the live run (owner's face, kept out of git) at the session scratchpad `p02-webcam-person.jpg`; log excerpt: `#1 6582 ms valid [person at laptop / webcam] 1:n@0.95 | 2:Y@0.98 p=Y | 3:n@0.90`.
- **Quality (3 calls per scene unless noted):**
  - Person at laptop: rule 2 match **21/21**; no false fire/cat in 21.
  - Empty room: all rules **no**, 3/3, confidence 0.90–0.99.
  - Candle photo on phone, held beside face: fire **0/3** (flame small in frame).
  - Candle photo close-up filling frame: fire **1/3**; the notes show Nano *sees* the candle ("A single candle is lit, but no fire") but does not count a candle flame as "fire". → Rule wording must say "any open flame, including a candle" (P06/P08).
  - Cat photo on phone (cat on cardboard boxes, not a counter): cat recognised in all notes; rule 3 correct "no" 2/3, one false "yes".
- **Quirks for P08:** `confidence` semantics flip (for a "no" it is sometimes 0.00, sometimes 0.99) — define it as P(rule matches) in the prompt or use match only. `personPresent` is not consistent across items of one answer — ask for it once (top-level field) instead of per rule.
- **Throughput implication:** ~5–6.5 s per frame check on this GPU ⇒ one batched check per camera every ~6 s at best; the router (P08) queue/priority design in spec §5.3 is needed. Re-using one session (not possible through the SDK today) might be faster — untested.
- **Tests:** `cd spikes/nano && npm test` → 4 files, 18 tests passed; `npm run build` OK.
- **Review:** final whole-branch review (fresh opus reviewer): 0 Critical, 0 Important. Deferred minors: cold call silently includes model download if status is `downloadable` and Download was not clicked; availability check omits `expectedOutputs`; summary "calls ok" counts invalid replies; valid replies not logged raw; per-call fresh session (noted above).
- **Rulings:** inlineData part needs `type: "inlineData"` in firebase 13.4 typings (plan omitted it); added an availability() error-path test.
