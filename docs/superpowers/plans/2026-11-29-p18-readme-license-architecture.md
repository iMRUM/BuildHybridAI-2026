# P18 README, Licence and Architecture Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an Apache-2.0 `LICENSE`, a judge-ready root `README.md` and `docs/architecture.md`, with a clean secret scan.

**Architecture:** Documentation only. The README is self-contained (story → try it → hybrid diagram → Firebase AI Logic pointers → features → accuracy → smoke-detector note → setup → disclosure → licence); `docs/architecture.md` holds the deeper walk-through. A small check script proves every code pointer in both files exists and that the scan is clean.

**Tech Stack:** Markdown, Mermaid (GitHub-rendered), bash.

**Spec:** `docs/superpowers/specs/2026-11-29-p18-readme-license-architecture-design.md`

## Global Constraints

- English only; no secrets, tokens, PII (no personal email) and no third-party logos or images.
- Numbers come only from `docs/evidence/accuracy.md`, `docs/evidence/cost.md`, P53's Log, P69's item file and knowledge-log claims; none invented.
- Hosted URL: `https://hearthguard-2026.web.app`; demo available until 2026-12-16.
- Licence: Apache-2.0, canonical text unmodified so GitHub's licence detection recognises it.
- Do not change app code.

## Review Focus

- A code pointer to a file that does not exist or was renamed → the check script fails (Task 1 test).
- Mermaid syntax errors → GitHub shows a raw error box; validate the block with `npx -y @mermaid-js/mermaid-cli` (Task 2 step).
- A claim stronger than the evidence (e.g. "100% accurate") → reviewer compares each number against its source file.
- An email or UUID pasted into docs (scanner hit) → `tools/check-secrets.sh` on all tracked files (Task 3).
- Setup steps that miss the gitignored `web/.env.local` App Check debug token → a fresh clone's AI calls 403; the setup section must say how to create it without giving a real token.

---

### Task 1: LICENSE and pointer check script

**Files:**
- Create: `LICENSE` (Apache-2.0 canonical text from https://www.apache.org/licenses/LICENSE-2.0.txt)
- Create: `tools/check-doc-links.sh` — `check-doc-links.sh <md>...`: extracts every backticked or `[..](path)` relative repo path (contains `/` or ends in a known extension, no `http`, no spaces) and exits 1 listing missing ones, 0 when all exist.

- [ ] **Step 1:** Write `LICENSE` (exact upstream text).
- [ ] **Step 2:** Write the script; run it on a temp markdown file holding `web/src/nope.ts` → expect exit 1 and the path printed; on one holding `web/src/App.tsx` → exit 0.
- [ ] **Step 3:** Commit `feat(P18): Apache-2.0 licence and doc pointer check`.

### Task 2: README.md and docs/architecture.md

**Files:**
- Create: `README.md`, `docs/architecture.md`

Firebase AI Logic pointers to use (verify each): `web/src/firebase/ai.ts`, `web/src/inference/router/deviceModel.ts` (on-device Nano, `ONLY_ON_DEVICE`, frames), `web/src/inference/router/router.ts`, `web/src/inference/cloud/verifier.ts` (cloud confirm + audio), `web/src/checkin/cloudCheckin.ts` and `session.ts` (Live API), `web/src/voice/tts.ts` (TTS), `web/src/inference/text/assistant.ts` / `answer.ts` / `rulePrompt.ts` (`PREFER_ON_DEVICE`), `web/src/inference/nanoOptions.ts`, `remoteconfig.template.json`, `functions/src/` (escalation, push), `firestore.rules`, `storage.rules`.

- [ ] **Step 1:** Write `README.md` with the ten sections in spec order; Mermaid flowchart of sources → triggers → Nano (one frame) → cloud (serious events, multi-frame, all audio) → actions/alerts → escalation; accuracy: shipped per-rule table, P53 8-rule table (precision/recall columns only), P69 custom-audio rows and the text/voice eval claims; setup from `web/package.json` scripts and `docs/firebase.md`.
- [ ] **Step 2:** Write `docs/architecture.md` (escalation ladder, router decisions and fail-open, privacy, data model under `households/{hid}`, app modes, Firebase services, stream relay §11); link it from the README.
- [ ] **Step 3:** Run `bash tools/check-doc-links.sh README.md docs/architecture.md` → exit 0.
- [ ] **Step 4:** Extract each Mermaid block and render with `npx -y @mermaid-js/mermaid-cli -i <block>.mmd -o <scratch>.svg` → succeeds.
- [ ] **Step 5:** Commit `docs(P18): README and architecture`.

### Task 3: Secret scan

- [ ] **Step 1:** Run `git ls-files -z | xargs -0 bash tools/check-secrets.sh` → expect exit 0. For each hit: remove it if it is a secret/PII; if it is a known-safe value (placeholder, public ID), record it in the item Log with the reason.
- [ ] **Step 2:** Commit any fixes `fix(P18): secret scan findings`.

### Task 4 (after merge, in /pick done): licence detected

- [ ] Once master is pushed: `gh api repos/iMRUM/BuildHybridAI-2026/license --jq .license.spdx_id` → `Apache-2.0`.
