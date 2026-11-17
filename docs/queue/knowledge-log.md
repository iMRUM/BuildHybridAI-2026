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
