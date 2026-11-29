# P95 TTS model migration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Spoken alerts use `gemini-3.8-flash-lite-tts` (the retired `gemini-3.1-flash-tts-preview` 403s), with the style in `speechMetadata` and WAV replies used as they are.

**Architecture:** One-file change in `web/src/voice/tts.ts` plus a price row and doc updates. The phrase cache keys on the model name, so old clips are not reused.

**Tech Stack:** TypeScript, `firebase/ai` (Gemini Developer API backend), Vitest.

**Spec:** `docs/superpowers/specs/2026-11-29-p95-tts-model-migration-design.md`

## Global Constraints

- Model id exactly `gemini-3.8-flash-lite-tts`; voice `Kore`; `languageCode: "en-US"`.
- Price: `{ inPerM: 0.5, outPerM: 6.0 }` (Standard, through 2026-12-31; $1.00 / $12.00 from 2027-01-01).
- The text sent is the phrase alone, no prefix. Style `"clear and firm"` goes in the part's `speechMetadata.style`.
- No new dependencies. Worktree needs its own `npm ci` in `web/` (never symlink `node_modules`).
- English only; `tools/check-secrets.sh --staged` before each commit.

## Review Focus

- A reply whose bytes are WAV but whose `mimeType` is missing: must not get a second header (detect with `isWav`).
- A raw `audio/l16` (PCM) reply: still wrapped with `pcmToWav` so Web Audio can decode it.
- The phrase text containing a colon or quotes ("Fire: kitchen"): sent verbatim as the part text.
- Old ledger entries priced under `gemini-3.1-flash-tts-preview` (persisted in the browser): keep that price row so they still price.
- A reply with no audio part: still throws `no audio in response` (existing behaviour, unchanged).

---

### Task 1: TTS on gemini-3.8-flash-lite-tts

**Files:**
- Modify: `web/src/voice/tts.ts`
- Modify: `web/src/inference/cost/prices.ts`
- Test: `web/src/voice/tts.test.ts`

**Interfaces:**
- Produces: `TTS_MODEL = "gemini-3.8-flash-lite-tts"`, `TTS_STYLE = "clear and firm"` (still exported; `cache.ts` hashes it). `createFirebaseSynth` signature unchanged.

- [ ] **Step 1: Write failing tests** in `tts.test.ts` (new `describe("TTS request and reply (P95)")`):
  - `sends the phrase verbatim with the style as speechMetadata`: after `synth("Fire: kitchen")`, `generateContent` was called with `[{ text: "Fire: kitchen", speechMetadata: { style: TTS_STYLE } }]`; `TTS_MODEL === "gemini-3.8-flash-lite-tts"`.
  - `a WAV reply passes through unchanged`: reply part `{ inlineData: { mimeType: "audio/wav", data: btoa(<pcmToWav(4 zero bytes) as binary string>) } }` → result equals those exact bytes.
  - `WAV bytes without a mimeType are not wrapped again`: same bytes, no `mimeType` → result equals them.
  - `a raw PCM reply is wrapped`: `{ mimeType: "audio/l16", data: btoa("\0\0\0\0") }` → `isWav(result)` and `result.length === 48`.
- [ ] **Step 2: Run** `npm --prefix web test -- src/voice/tts.test.ts`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement** in `tts.ts`: model id, `TTS_STYLE`, call `model.generateContent([{ text, speechMetadata: { style: TTS_STYLE } }])`; take the first inline part's bytes; return them as is when `isWav(bytes)`, else `pcmToWav(bytes)`. Update the file header comment. In `prices.ts` add `"gemini-3.8-flash-lite-tts": { inPerM: 0.5, outPerM: 6.0 }` with a source/date comment; keep the old row, commented as retired 2026-11-17 and kept for stored ledger entries. Update `wav.ts` top comment (3.8 returns WAV; PCM path is a fallback).
- [ ] **Step 4: Run** `npm --prefix web test` (all) and `npm --prefix web run build`. Expected: all pass, build clean.
- [ ] **Step 5: Commit** `fix(P95): TTS on gemini-3.8-flash-lite-tts (3.1 preview retired)`.

### Task 2: Docs name the new model

**Files:**
- Modify: `README.md:68`, `web/src/voice/README.md:9`, `docs/evidence/cost.md` (lines 33, 36, 81)

- [ ] **Step 1:** Replace the model name; in `web/src/voice/README.md` describe the prompt as "phrase text, style `clear and firm` in `speechMetadata`". In `cost.md` the TTS price footnote becomes $0.50 in / $6.00 audio out per 1M (25 audio tokens/s, Standard through 2026-12-31, from aistudio.google.com/docs/models/gemini-3.8-flash-lite-tts), and the per-call cost is recomputed (≈12 in + ≈75–100 out tokens → about $0.0005–0.0006). Note in one line that the 3.1 preview shut down 2026-11-17.
- [ ] **Step 2:** `grep -rn "flash-tts-preview" README.md web/src docs/evidence` shows only the retired price-row comment.
- [ ] **Step 3: Commit** `docs(P95): name gemini-3.8-flash-lite-tts`.

### Task 3: Land and verify live (after `/pick done P95` and the merge)

- [ ] Merge to master, `firebase deploy --only hosting` from the root checkout on master, confirm the live bundle contains `gemini-3.8-flash-lite-tts`.
- [ ] Hosted guest demo in Playwright: rules editor "Preview phrase" → TTS request 200, no 403 in the console. Record the critical-alert check method (alerts view **Read aloud**, or the owner's Nano Chrome) in the item Log.
