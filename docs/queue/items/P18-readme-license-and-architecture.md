# P18 — README, license and architecture

Status lives in the index (`../README.md`), not here.

## Why

Stage One of judging is pass/fail on submission requirements: the repo must explain itself and carry a visible licence.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §3 (rules: repo, license, no secrets, disclosure)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §2 items 2 and 4
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §1 (why hybrid)

## Decided

- Apache-2.0, visible in the GitHub About section.
- The repo is public on GitHub.

## Open question

What story does the README tell: value proposition, then hybrid architecture, then setup?

## Done when

- LICENSE (Apache-2.0) is detected and shown on the GitHub repo page.
- The README covers the value proposition, features, how Firebase AI Logic is used (with code pointers), the hybrid architecture diagram, setup and run steps, a disclosure of pre-existing code, and a note that this complements a smoke detector.
- A secret scan of the repo is clean.
- An accuracy table from the P32 runs is in the README, with the P53 custom-rules-beyond-the-home table (P53's Log; P69's updated audio rows if it lands first), and the Live API / TTS / `PREFER_ON_DEVICE` features that landed are described with code pointers.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.
- 2026-11-21 amendment (spec §10.5): now depends on P32. *Done when* also needs an accuracy table from the P32 harness runs (precision and recall per rule, on-device vs cloud, cloud calls avoided) and a mention of the Live API, TTS and `PREFER_ON_DEVICE` features (P34-P37) that have landed.
- 2026-11-22: amended (owner, via P53 follow-up): the README accuracy section also carries P53's custom-rule table (8 rules beyond the home, from P53's Log), with P69's audio rows when available.
- 2026-11-29: **done** (session `4f5a2524-7543-4ff5-b4e1-feb6c9c536d2`, `/pick --turbo`, not dispatched). Spec `docs/superpowers/specs/2026-11-29-p18-readme-license-architecture-design.md`, plan `docs/superpowers/plans/2026-11-29-p18-readme-license-architecture.md` (executed inline).
  - Added `LICENSE` (canonical Apache-2.0, GitHub blob `d645695`), a root `README.md` (story → Try it → Mermaid hybrid diagram → Firebase AI Logic table with code pointers → features → accuracy → smoke-detector note → setup → disclosure → licence) and `docs/architecture.md` (pieces diagram, frame-to-event walk-through, privacy table, text assistants, data model, cost limits, tools).
  - Accuracy section: P46/P55 built-in table, the 2026-11-27 re-score on `hearthguard-2026` (smoke 100/100, glass 75/46, birdsong 89/94), P53's 8 custom rules, P69's custom-audio rows, P48/P49/P56 claims. The fall check-in is described honestly as `generateContent` on audio: the Live API refuses App Check on the web (firebase-js-sdk #10018).
  - `tools/check-doc-links.sh <md>...` fails on any repo path a doc names that does not exist: `bash tools/check-doc-links.sh README.md docs/architecture.md` → exit 0. Both Mermaid diagrams render with mermaid-cli (no syntax errors).
  - Secret scan: `tools/check-secrets.sh` over all 1085 tracked text files → 88 hits, none a secret (Claude session ids in item logs, public Google service-account names, test fixtures such as `lab@example.invalid`). The `AIza…` keys are the public Firebase web config; the README says so. No personal email in any file (it remains in commit authorship: P20's go-public rewrite).
  - Final whole-branch review (fresh Opus reviewer): 0 Critical, 6 Important (rule test is on-device, caps are per browser, audio 10-min heartbeat, privacy rows, 2026-11-27 rows, setup steps) plus 6 minors re-graded up; all fixed and pinned by a RED→GREEN claim check. Deferred minors: custom rules also send up to 5 frames; every built-in (not only critical) confirms in the cloud; P53 vs P69 chainsaw/frogs precision differ by run without a note; the cost line compares sessions of different length; boxes only for tiles with boxes on. Ruling to check: "Java 21 for the emulators" came from the reviewer's memory of firebase-tools v14.
  - After merging master: P95 (guest TTS 403) was queued meanwhile, so the README's Try-it step no longer promises read-aloud for guests; P95 may add it back once fixed.
  - Licence detection on GitHub is read from the default branch: after master is pushed, `gh api repos/iMRUM/BuildHybridAI-2026/license --jq .license.spdx_id` should print `Apache-2.0` (the About section shows it publicly only after P20).
