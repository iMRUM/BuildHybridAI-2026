# P35 Spoken alerts and `speak` action Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a `speak` rule action and read critical alerts aloud, using `gemini-3.1-flash-tts-preview` through Firebase AI Logic, with each phrase synthesised once.

**Architecture:** A new `web/src/voice/` module turns text into WAV bytes (TTS → PCM → WAV) behind a cache (memory → IndexedDB → TTS). The P12 action runner plays speech on the hub through `SoundPlayer.playBytes`, and sends it to phones over the existing `cmd` data channel (`speak` by key, `speak-chunk` on a miss). Critical events are spoken on the hub before the siren.

**Tech Stack:** TypeScript, React 19, Vite, Vitest (jsdom), `firebase` 13.4.0 (`firebase/ai`), Firestore rules tests via emulator.

**Spec:** `docs/superpowers/specs/2026-11-21-p35-spoken-alerts-tts-design.md`

Session lines: you are already in `.worktrees/P35` (no new worktree). At finishing, run `/pick done P35` first. Ask choices and approvals with `AskUserQuestion`.

## Global Constraints

- Model `gemini-3.1-flash-tts-preview`, voice `Kore`, `languageCode: "en-US"`, prompt `Say clearly and firmly: <text>`.
- PCM is 24 kHz, mono, 16-bit little-endian.
- `speak.text`: 1–120 characters after trim; `on` ∈ `detecting | hub | all`; no other keys.
- Cache key: SHA-256 hex of `` `${model}|${voice}|${style}|${text}` ``.
- Chunk size 16 KB of raw bytes (base64 on the wire); clip max 1 MB; phone keeps ≤ 20 clips.
- Read-aloud before siren waits at most 8 s; then the siren starts regardless.
- Daily cap: 100 new syntheses per browser per day (localStorage); over it → `error: "speech limit"`.
- Hub setting key `hg.readCriticalAloud`, default on.
- No deploy in this item.

## Review Focus

1. Speech synthesis that throws or hangs while a siren event arrives — siren must still start within 8 s (Task 4 test `siren starts after 8 s when read-aloud hangs`).
2. A phone that disconnects mid-transfer — logged `offline`/`error`, other targets unaffected (Task 5 test `phone closing mid-chunk logs offline`).
3. Two events speaking the same new phrase at once — one TTS call (Task 2 test `concurrent gets share one synth`).
4. Phone receiving non-WAV bytes or chunks for an unknown key / out of order — `error`, no crash (Task 6 tests).
5. Read aloud pressed while the tab's sound is blocked — the click unlocks then plays (Task 7 test `read aloud unlocks then plays`).

---

### Task 1: `speak` action in the model, rules and descriptions

**Files:**
- Modify: `web/src/rules/model.ts` (Action union, `actionErrors`, export `MAX_SPEAK = 120`)
- Modify: `firestore.rules` (`isValidActions` + header comment)
- Modify: `web/src/ui/hub/rules/describe.ts` (`describeActions`)
- Test: `web/src/rules/model.test.ts`, `web/test/firestore.rules.test.ts`, `web/src/ui/hub/rules/describe.test.ts`

**Interfaces:** Produces `Action` variant `{ type: "speak"; text: string; on: SoundTarget }`, `MAX_SPEAK`.

- [ ] Step 1: Tests. `validateActions([{type:"speak",text:"Off the counter!",on:"detecting"}])` → `[]`; errors for `text:""`, `"   "`, 121 chars, `on:"phone"`, extra key `x`. Rules test `accepts a speak action` (assertSucceeds) and add to `rejects bad actions` the same four bad cases. `describeActions([{type:"speak",text:"Off!",on:"hub"}],[])` → `say “Off!” on hub`.
- [ ] Step 2: Run `npm --prefix web test -- model describe` → FAIL.
- [ ] Step 3: Implement. Rules: `(a.keys().hasAll(["type","text","on"]) && a.keys().hasOnly(["type","text","on"]) && a.type == "speak" && isText(a.text, 1, 120) && a.on in [...])` (check `isText` trims or matches the model's trim rule; if it does not trim, add `a.text.trim().size() > 0`).
- [ ] Step 4: `npm --prefix web test` PASS; `npm --prefix web run test:rules` PASS.
- [ ] Step 5: Commit `feat(P35): speak action in model and firestore rules`.

### Task 2: Voice module — WAV, TTS, cache

**Files:**
- Create: `web/src/voice/wav.ts`, `web/src/voice/tts.ts`, `web/src/voice/cache.ts`, `web/src/voice/idbStore.ts`, `web/src/voice/README.md`
- Test: `web/src/voice/wav.test.ts`, `web/src/voice/cache.test.ts`

**Interfaces (produces):**
- `pcmToWav(pcm: Uint8Array, sampleRate = 24000): Uint8Array` and `isWav(b: Uint8Array): boolean` (RIFF…WAVE).
- `TTS_MODEL`, `TTS_VOICE`, `TTS_STYLE` constants; `createFirebaseSynth(ai: AI): (text: string) => Promise<Uint8Array>` (returns WAV; throws `"no audio in response"` if no inline data).
- `type ClipStore = { get(key: string): Promise<Uint8Array | null>; put(key: string, b: Uint8Array): Promise<void> }`; `memoryStore()`; `idbStore(): ClipStore` (DB `hearthguard-speech`, store `clips`; every op catches and degrades to null/no-op).
- `createSpeechCache(deps: { synth; store: ClipStore; kv?: KV; now?: () => number; log?: (m: string) => void }): SpeechCache` where `SpeechCache = { get(text: string): Promise<{ key: string; bytes: Uint8Array }>; keyOf(text: string): Promise<string>; stats(): { synthCalls: number } }`.
- `sharedSpeech(): SpeechCache` (lazy singleton using `getAI(app, { backend: new GoogleAIBackend(), useLimitedUseAppCheckTokens: true })` and `idbStore()`, `browserKV()` from `inference/router/cap.ts`).

- [ ] Step 1: Tests: `pcmToWav` header (bytes 0–3 `RIFF`, 8–11 `WAVE`, sample rate 24000 at offset 24, data size = pcm length at 40); `isWav` false for random bytes. Cache: `second get of same text makes no synth call` (`synthCalls` 1, log called once with `[tts] synth <key>`); `concurrent gets share one synth`; `store hit makes no synth call`; `failure is not cached` (synth rejects once then resolves → second get succeeds, 2 calls); `different text → different key`; `cap: 101st new phrase in a day rejects "speech limit"`, cache hits still succeed; cap resets next day.
- [ ] Step 2: Run → FAIL.
- [ ] Step 3: Implement. Key via `crypto.subtle.digest("SHA-256", …)`. Cap: kv key `hg.ttsCount` holding `{day:"YYYY-MM-DD",n}`, counted only on a real synth call.
- [ ] Step 4: Run `npm --prefix web test -- voice` PASS; `npx --prefix web tsc --noEmit -p web` clean.
- [ ] Step 5: Commit `feat(P35): voice module (TTS, WAV, phrase cache)`.

### Task 3: `SoundPlayer.playBytes`

**Files:** Modify `web/src/actions/player.ts`; Test `web/src/actions/player.test.ts`.

**Interfaces:** Produces `playBytes(id: string, bytes: Uint8Array): Promise<PlayResult>` — same `blocked`/`skipped`/reservation/`onended` semantics as `play`, decoding `bytes` (copy into a fresh `ArrayBuffer`, since `decodeAudioData` detaches). Decoded buffers are cached by `id` like `play`.

- [ ] Step 1: Tests: plays and reports `durationMs`; `blocked` when suspended; second concurrent call same id `skipped`; decode error rejects and frees the id.
- [ ] Step 2–4: FAIL → implement (share the private path with `play` by passing a loader) → PASS.
- [ ] Step 5: Commit `feat(P35): player plays raw bytes`.

### Task 4: Runner speaks on the hub; critical read-aloud before the siren

**Files:**
- Modify: `web/src/inference/router/router.ts` (`ConfirmedEvent.alertText?: string`; `emitConfirmed(id, rule, source, alertText?)` passing the text each call site already has: `localText`, `r.alertText || localText`, or the write's `alertText`)
- Modify: `web/src/actions/runner.ts`
- Modify: `web/src/ui/hub/useActionRunner.ts`
- Test: `web/src/actions/runner.test.ts`, `web/src/inference/router/router.test.ts` (one assertion that a confirmed event carries `alertText`)

**Interfaces:**
- Consumes: `SpeechCache` (Task 2), `playBytes` (Task 3).
- Produces: `RunnerDeps.speech?: Pick<SpeechCache, "get">`, `RunnerDeps.readCriticalAloud?: () => boolean`, `RunnerDeps.speakTimeoutMs?: number` (default 8000); `ActionRunner.speakNow(text: string): Promise<ActionResult>` (hub only, used by preview/Read aloud); exported `READ_ALOUD_KEY = "hg.readCriticalAloud"` and `readAloudSetting(kv): { get(): boolean; set(v: boolean): void }` in `runner.ts`.

Behaviour:
- `speak` hub target: `speech.get(text)` → `player.playBytes("speak:"+key, bytes)`; mutes exactly as `playOnHub`. Log entry `sound: "“"+text+"”"`.
- `handle(e)`: if `e.rule.severity === "critical"` and `readCriticalAloud()` → speak `e.alertText ?? \`${e.rule.name} in the ${e.source.room}.\`` on the hub first, raced against `speakTimeoutMs` (measure "until playback starts", not until it ends — then wait for the returned `durationMs` before the siren, still capped at 8 s total from the event); then run the actions as today. Other actions besides `siren` need not wait — only the siren is sequenced after speech.
- No `speech` dep → `speak` logs `error: "speech unavailable"`.

- [ ] Step 1: Tests (fake timers, fake player with `playBytes`): `speak on hub plays bytes and mutes hub sources`; `critical event speaks alert text before siren` (order of player calls); `siren starts after 8 s when read-aloud hangs`; `read-aloud failure logs error and siren starts at once`; `read-aloud off → no speech`; `warning event → no read-aloud`; `fallback text when alertText missing`; router test asserts `alertText` on the emitted event.
- [ ] Step 2: FAIL. Step 3: implement (hub path only; phone `speak` targets stay `error: "not yet"` until Task 5). Wire `useActionRunner`: `speech: sharedSpeech()` (injectable via opts), `readCriticalAloud: () => readAloudSetting(browserKV()).get()`.
- [ ] Step 4: `npm --prefix web test` PASS. Step 5: Commit `feat(P35): speak on hub and read critical alerts aloud before the siren`.

### Task 5: Runner sends speech to phones (hub side of the protocol)

**Files:** Modify `web/src/actions/runner.ts`; Test `web/src/actions/runner.test.ts`.

**Interfaces:** Wire protocol (shared with Task 6, define in `web/src/voice/protocol.ts`): `SPEAK_CHUNK_BYTES = 16384`, `MAX_CLIP_BYTES = 1_048_576`, `toBase64(u8)`, `fromBase64(s)`. Commands: `{type:"speak", key}` → replies `played{durationMs}` | `skipped` | `blocked` | `need-audio` | `error{reason}`; `{type:"speak-chunk", key, i, n, data}` → `ok` | `error{reason}`.

Behaviour: `playSpeechOnPhone(p, text)`: get bytes; `speak{key}`; on `need-audio` send chunks `i=0..n-1` sequentially (each through `sendWithTimeout`), then `speak{key}` again; a second `need-audio` → `error: "phone lost audio"`. Mutes as `playOnPhone`. Clip over 1 MB → `error: "clip too large"`. Routing identical to `sound` (`detecting`/`hub`/`all`).

- [ ] Step 1: Tests: `phone with cached key plays without chunks`; `phone missing key gets n chunks then plays` (n = ceil(bytes/16384)); `phone closing mid-chunk logs offline`; `speak on all plays hub and each phone`; `detecting non-webrtc source → hub`.
- [ ] Step 2–4: FAIL → implement → PASS.
- [ ] Step 5: Commit `feat(P35): send spoken phrases to phone nodes over the data channel`.

### Task 6: Phone node plays speech

**Files:** Modify `web/src/actions/nodeHandlers.ts` (new `speakHandler(player, onPlayed?)` returning `speak` and `speak-chunk` handlers); Modify `web/src/ui/node/NodeScreen.tsx` (merge handlers; show “Said: …” not needed — show `speech` like a played sound using `sound: "speech"`); Test `web/src/actions/nodeHandlers.test.ts`.

Behaviour: in-memory `Map<key, Uint8Array>` LRU of 20; partial transfers in a `Map<key, {n, parts[]}>`; `speak-chunk` validates `i` integer in `[0,n)`, `n` ≤ ceil(1 MB/16 KB), consistent `n`; on last part assembled, require `isWav` and total ≤ 1 MB, else `error`, drop partial. `speak{key}` with key cached → `player.playBytes("speak:"+key, bytes)` mapped to replies; unknown → `need-audio`.

- [ ] Step 1: Tests: `unknown key → need-audio`; `chunks then speak → played`; `non-WAV bytes → error and not cached`; `chunk index out of range → error`; `21st clip evicts the oldest`; `blocked player → blocked`.
- [ ] Step 2–4: FAIL → implement → PASS (`npm --prefix web test`).
- [ ] Step 5: Commit `feat(P35): phone node speaks phrases from the hub`.

### Task 7: UI — rules editor, hub toggle, Read aloud, test panel

**Files:**
- Modify: `web/src/ui/hub/rules/ActionsPicker.tsx` (+ `onPreviewSpeak?: (text: string) => void` prop, passed where `onPreview` is)
- Modify: `web/src/ui/hub/SoundBanners.tsx` (export `ReadAloudToggle` checkbox "Read critical alerts aloud", rendered beside `SoundIndicator` in `HubScreen.tsx`)
- Modify: `web/src/ui/alerts/AlertDetail.tsx` (+ `DetailDeps.speak?: (text: string) => Promise<void>`; default: `sharedPlayer().unlock()` then `sharedSpeech().get(text)` → `sharedPlayer().playBytes`)
- Modify: `web/src/ui/hub/TestActionsPanel.tsx` (a "Speak test phrase" option using `speak("Off the counter!", on: detecting)`)
- Test: `web/src/ui/hub/rules/pickers.test.tsx`, `web/src/ui/alerts/alerts.test.tsx`, `web/src/ui/hub/components.test.tsx`

Copy: button **Add spoken phrase**; input `aria-label="Phrase"`, placeholder `Off the counter!`, `maxLength={120}`; select `aria-label="Say on"`; preview `aria-label="Preview phrase"`; remove `aria-label="Remove phrase"`; alert button **Read aloud** (shown only when `alertText`), shows "Speaking…" while pending and an inline error on failure.

- [ ] Step 1: Tests: `Add spoken phrase adds a speak action`, editing text/target updates it, disabled at `MAX_ACTIONS`; `read aloud unlocks then plays` (deps.speak called with the alert text); no button without alert text; toggle writes `hg.readCriticalAloud`.
- [ ] Step 2–4: FAIL → implement → PASS; `npm --prefix web run build` clean.
- [ ] Step 5: Commit `feat(P35): rules editor, hub toggle and Read aloud for speech`.

### Task 8: Docs and live check

**Files:** Modify `web/src/actions/README.md` (speak routing row, protocol, read-aloud ordering), `web/src/voice/README.md`.

- [ ] Step 1: Update docs.
- [ ] Step 2: Live check against real AI Logic (dev server, `?debug=actions`): Speak test phrase twice on the hub → console shows one `[tts] synth` line. With the Pixel paired, a custom rule `speak("Off the counter!", on: detecting)` → phone speaks. Fire a critical test action → hub speaks, then siren. If the phone or the owner is unavailable, record what was and wasn't verified live.
- [ ] Step 3: Full `npm --prefix web test`, `npm --prefix web run test:rules`, `npm --prefix web run build`. Commit `docs(P35): speech actions`.
