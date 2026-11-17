# P02 — On-device Nano spike (go/no-go): design

Short design (small change). Approved by the owner 2026-11-17.

## Intent

Settle the project's biggest technical risk by 2026-11-19: does Firebase AI Logic
`InferenceMode.ONLY_ON_DEVICE` answer about a live webcam JPEG with schema-valid
JSON on the Linux hub (Chrome 157)? Measure latency and eyeball quality for fire,
person present, and cat on counter. If Linux fails, repeat on the Windows hub.

## Goals / non-goals / anti-goals

- Goal: a recorded run plus measurements in the P02 item Log (see *Done when* in
  `docs/queue/items/P02-on-device-nano-spike-go-no-go.md`).
- Non-goal: reusable app code. The spike is throwaway and is not imported by `web/`.
- Anti-goals: committing test images, debug tokens or secrets; any cloud fallback
  hiding an on-device failure (mode is strictly `ONLY_ON_DEVICE`).

## Findings (2026-11-17)

- Disk: 53 GB free (Chrome needs ~22 GB).
- Existing model on disk: `v3Nano` (manifest 2025.8.8), ~4 GB; Chrome may fetch a newer one.
- Required Chrome flag: `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input` → Enabled, restart.
- On-device JSON: `onDeviceParams.responseConstraint` (JSON schema or `Schema` helper).

## Approaches

1. **Copy P01's Vite + App Check + AI Logic setup into `spikes/nano` (chosen).**
   Proven config, minimal new code.
2. Raw `LanguageModel` Prompt API in DevTools. Fast, but does not prove the
   Firebase AI Logic path the rules require. Rejected.
3. Build it inside the future `web/` app. P03 owns `web/`; it is not ready. Rejected.

## Design

- `spikes/nano`: Vite + TS page, Firebase config, App Check (reCAPTCHA Enterprise
  + debug token from `.env.local`), `getGenerativeModel(ai, { mode: ONLY_ON_DEVICE,
  onDeviceParams: { promptOptions: { responseConstraint } } })`.
- Availability panel: `LanguageModel.availability()`, a "download" button with
  progress via `LanguageModel.create({ monitor })`.
- Frame source: webcam (`getUserMedia` → canvas → JPEG, modest size e.g. 640 px wide)
  or a file picker for local still images (never committed).
- One prompt per frame, spec §5.3 shape: numbered rules (1 fire/smoke,
  2 person present, 3 cat on kitchen counter) → JSON array
  `{ruleId, match, confidence, personPresent, note}`; parse and validate in code.
- "Run 1" and "Run N (20)" buttons; log each call's latency; report cold
  (first call after page load), warm median, p95; show raw JSON and validity.
- Sample frames: lit candle/lighter to the webcam (fire), owner in frame (person),
  owner's cat or a cat photo on the phone held to the camera (cat).
- Results (screenshot/log, latency, quality note, flags) go into the P02 Log.

## Left to the builder

Exact prompt wording, JPEG size/quality, schema helper vs plain JSON schema,
UI layout, small pure-function unit tests (parsing, percentiles) if cheap.

## Chain instructions

- When you reach `superpowers:finishing-a-development-branch`, run `/pick done P02` first, which closes the item and then finishes the branch.
- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of `superpowers:writing-plans`.
