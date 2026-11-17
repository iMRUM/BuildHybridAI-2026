# Knowledge log

Dated entries, newest last. Grep, do not read whole.

## 2026-11-17: P01 Firebase project setup done

- **Changed:** project `hearthguard-2026` on Blaze, all services initialised from the repo root (see `docs/firebase.md`). AI Logic works from the browser with App Check enforced (`OK: ready`). Model `gemini-3.8-flash`, also in Remote Config `cloud_model_name`. `tools/check-secrets.sh --staged` should run before every commit (it is not a hook yet).
- **Blocker found and resolved:** spec §3's "AI Logic at no cost on the free tier" does not hold on Blaze: the Gemini API becomes paid tier, and this billing account is Prepay. The owner bought $5 of credits in AI Studio (project imported there). Calls fail with HTTP 429 when the balance hits $0: check the balance first. Cloud prompt-tuning (P06) should watch spend.
- **Gotchas for later items:** a fresh project's AI Logic calls can 403 (`USER_PROJECT_DENIED`) for ~20 min after `init ailogic`; App Check debug tokens live only in env / gitignored files; Firestore, Storage and Auth are NOT App Check-enforced yet (P03/P05/P10 decide); `firebase deploy --only remoteconfig` overwrites console edits.
- **Next:** P02 (Nano spike) and P03 (app shell and deploy) are unblocked.
- **Owner owes:** (1) every commit's author email is the owner's personal Gmail; before the repo goes public, decide whether to switch `user.email` to a GitHub noreply address and rewrite history (needs a force-push; P18 or earlier). (2) Optional: add `tools/check-secrets.sh --staged` as a pre-commit hook.
- **Deferred minors from review:** spike error text points at a missing `.env.example`; scanner `--staged` header parsing can be fooled by added lines starting `++ ` or quoted paths; the scanner test file is skipped entirely; spike `MODEL_NAME` duplicates Remote Config; hosting placeholder is the stock init page; emulator hub/logging/functions ports unpinned (5000 clashes with macOS AirPlay); spike call has no timeout.

- 2026-11-17 owner decision: keep the repo private until submission; the author-email rewrite happens in the go-public step (P18/P20), before the first public push.

## 2026-11-17: P02 on-device Nano spike done — GO on Linux

- **Changed:** throwaway `spikes/nano` page proves Firebase AI Logic `ONLY_ON_DEVICE` + webcam JPEG + `responseConstraint` JSON schema works on the Linux hub (Chrome 157, RTX 4060). 54/54 replies valid JSON. Windows fallback not needed.
- **Numbers:** cold 10.0 s (first since Chrome start), warm median 5.0–6.3 s, p95 6.5–6.8 s per batched 3-rule frame check. Plan the router (P08) around ~1 check per camera per ~6 s.
- **Model:** Chrome still has `v3Nano` 2025.8.8 (not "Nano 4"); flag `prompt-api-for-gemini-nano-multimodal-input` already on. If Chrome updates the model, re-measure.
- **Prompt lessons for P06/P08:** say "any open flame, including a candle" — Nano sees a candle but says "no fire"; define `confidence` as P(match) (it flips between 0.00 and 0.99 for "no"); ask `personPresent` once at top level (inconsistent per item); notes are good for the alert text.
- **Blockers:** none.
- **Next:** P03 (app shell) is the other unblocked phase-A item; P06/P08 can use these prompt lessons.
- **Owner owes:** nothing new. Optional: real-flame and real-cat frames for P04 footage, since phone photos of a flame were weak.
