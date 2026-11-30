# Devpost last check (P130)

Checked 2026-11-30 12:50-13:00 PT, about 1 hour before the 14:00 PT deadline. Pages read in Chrome:
the overview, /rules, update 47985 ("Your weekend game plan") and update 47953 ("Last build week").
As the owner asked, this check assumes the demo video is uploaded.

Status key: **met**, **NOT MET**, **owner-only** (only the owner can do or confirm it on Devpost/YouTube).

| # | Requirement (source) | Status | Evidence |
|---|---|---|---|
| 1 | Gen AI app on Firebase AI Logic, plus supported products (rules §6, overview) | met | `firebase/ai` imported and called: `web/src/inference/text/assistant.ts` (`getGenerativeModel`, `InferenceMode`), `web/src/voice/tts.ts`, entry `web/src/firebase/ai.ts`; Firestore, Auth, Remote Config, App Check in use (README "Where Firebase AI Logic is used") |
| 2 | Platform Web (Chrome) with Gemini Nano via AI Logic (rules §6) | met | `InferenceMode.ONLY_ON_DEVICE` / `PREFER_ON_DEVICE` paths in `assistant.ts`; P20 decided Web (Chrome) |
| 3 | App Check required (rules §6, update 47953) | met | `initializeAppCheck(..., ReCaptchaEnterpriseProvider)` in `web/src/firebase/app.ts`; enforced per README |
| 4 | Select at least one platform on the form (rules §6) | owner-only | Select **Web (Chrome)** |
| 5 | Text description: AI Logic use, features, value proposition (rules §6, update 47985) | owner-only | README holds all three to copy from; P20 says use P114's pitch |
| 6 | Existing app: summary of what was built in the period (rules §6) | met (n/a) | New project; first commit is in the submission period |
| 7 | Disclose pre-existing code/work used (rules §6) | met | README "Built with / third-party" section: dependencies, go2rtc, media licences (`assets/LICENSES.md`) |
| 8 | Repo URL on GitHub/GitLab (rules §6) | owner-only | https://github.com/iMRUM/BuildHybridAI-2026 goes in the form |
| 9 | Repo **public** (rules §6, both updates) | **NOT MET** | `gh repo view`: `"visibility":"PRIVATE"` at 12:52 PT. Judges can't open it. Also: all 1376 commits use the owner's personal Gmail as author email (see memory note: settle before going public) |
| 10 | Open-source licence file, detected in About (rules §6) | met once public | GitHub detects `gpl-3.0` (`gh repo view` licenseInfo). README said Apache-2.0; fixed on this branch to GPL-3.0 to match `LICENSE` (changed by owner 2026-11-29, c94a531) |
| 11 | Repo has source, assets, setup instructions, value proposition (rules §6, update 47953) | met | README: pitch (value), "Setup and run", tests, deploy, "Use your own Firebase project" |
| 12 | AI Logic called at runtime, not only named in README (rules §6) | met | See #1 |
| 13 | Demo video ≤ 3 min, shows the app working (rules §6, update 47985) | owner-only | Assumed uploaded; confirm length ≤ 3:00 |
| 14 | Video on YouTube, **public**, link in form (rules §6) | owner-only | Confirm visibility "Public" (not Unlisted/Private) and that processing finished |
| 15 | Video in English or English subtitles (rules §6) | owner-only | Confirm |
| 16 | Hosted URL for testing (encouraged) | met | https://hearthguard-2026.web.app returned HTTP 200 at 12:52 PT; README says it stays up to 2026-12-16 (judging ends 12-16) |
| 17 | Testing access without restriction; login credentials if private (rules §6) | met | "Try the demo" needs no login (README step 2, P20 decided) |
| 18 | Free of charge until judging ends (rules §6) | met | No paywall; hosted until 2026-12-16 |
| 19 | No production API keys, secrets, PII in repo/form (rules §6, update 47953) | met, with a note | `git grep` for key, private-key and token patterns found only the Firebase web `apiKey` (a public client identifier, documented as such in README). No `.env`/service-account files tracked. Note: the author email in commit history is personal data (see #9) |
| 20 | App supports English; materials in English (rules §6) | met | UI and README are English |
| 21 | No third-party logos/trademarks/ads in the submission (rules §6) | met (repo) / owner-only (video) | README: no third-party logos; `assets/LICENSES.md`. Confirm the video too |
| 22 | Original work, open-source licences respected (rules §6) | met | Dependency and media licences listed |
| 23 | Submitted, not draft, before 14:00 PT (rules §4, §7) | owner-only | Press **Submit**; no edits after 14:00 PT, and later repo commits aren't evaluated |
| 24 | Team members added on Devpost (rules §6) | owner-only | Solo entry, nothing to add |

## Still open before 14:00 PT

1. **Make the repo public** (#9). Decide first about the personal Gmail in commit history.
2. Merge this branch so the README licence matches `LICENSE`, then push before the repo goes public.
3. On Devpost: platform Web (Chrome), description, repo URL, hosted URL, YouTube link (public, ≤ 3 min, English), then **Submit**.
