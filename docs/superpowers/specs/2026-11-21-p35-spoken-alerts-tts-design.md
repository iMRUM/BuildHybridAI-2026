# P35 — Spoken alerts and the `speak` action (TTS): design

Queue item: `docs/queue/items/P35-spoken-alerts-and-speak-action-tts.md`. Project spec: §10.2, §5.2, §5.4.

**Session lines (keep through plan and execution):**
- You are already in this item's isolated worktree (`.worktrees/P35`). Do not create another worktree (skip `superpowers:using-git-worktrees`).
- When you reach `superpowers:finishing-a-development-branch`, run `/pick done P35` first.
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves this spec, invoke `super2powers:plan-execute <this spec path>` in place of `superpowers:writing-plans`.

## Intent

A sound file can only startle; a spoken sentence says what is wrong. Speech reaches people who aren't looking at a screen, and makes the custom-rule deterrent personal ("Off the counter!"). It is also a visible use of a second Firebase AI Logic model (`gemini-3.1-flash-tts-preview`, billing not required) for the judges.

## Goals

1. A rule action `speak(text, on: detecting | hub | all)`, same targets and routing as `sound`.
2. Critical alerts are read aloud on the hub by default, **once, before the siren starts** (owner, 2026-11-21).
3. A **Read aloud** button on an alert in the alerts view (hub or phone).
4. Each phrase is synthesised once and reused; repeats make no TTS call.

**Non-goals:** voice choice in the UI, multi-speaker, other languages, streaming TTS, speech on phones for critical alerts automatically (phones get push; they can tap Read aloud).
**Anti-goals:** speech delaying the push or the event write; speech audio leaving the home (no Storage upload); our own speech triggering our own audio rules.

## Constraints

- Firebase AI Logic web SDK (`firebase` 13.4.0 has `ResponseModality.AUDIO` and `speechConfig`), `GoogleAIBackend`, limited-use App Check tokens, like `inference/router/firebaseRouter.ts`.
- TTS output is raw PCM, 24 kHz, mono, 16-bit, base64 in `inlineDataParts()[0]`.
- No `hosted:firebase`: this item deploys nothing. `firestore.rules` changes reach production with the next deploying item (same as P12's sounds note).
- P34 (in progress) also touches `web/src/inference/router`; keep the router change here to one optional field.

## Approaches (owner picked A)

- **A. Hub synthesises, caches in IndexedDB, sends WAV bytes to phones over the `cmd` data channel in chunks; phones keep a memory cache by key.** No deploy, no cloud copy of the audio. *Picked.*
- B. Hub uploads WAV to Storage; phones fetch it like an uploaded sound. Reuses `play-sound`, shares a cache, but needs `storage.rules` + deploy and puts household audio in the cloud.
- C. Every device calls TTS itself. Needs App Check/sign-in on camera nodes; duplicate calls and caches.

## Design

### Model and rules (`rules/model.ts`, `firestore.rules`)
- New action `{ type: "speak"; text: string; on: SoundTarget }`. `text` is 1–120 characters after trim, no other keys. `validateActions` and `firestore.rules`' `isValidActions` accept it; rules tests cover accept and reject cases (too long, empty, bad `on`, extra key).
- `describe.ts` gives a readable line ("Say "Off the counter!" on the detecting device").

### Voice module (`web/src/voice/`)
- `tts.ts`: `synthesize(text) → Promise<Uint8Array>` (WAV bytes). Model `gemini-3.1-flash-tts-preview`, voice `Kore`, `languageCode: "en-US"`. Prompt: `Say clearly and firmly: <text>`. Wraps PCM in a 44-byte WAV header (`pcmToWav`, pure, tested).
- `cache.ts`: `createSpeechCache({ synth, store })` → `get(text): Promise<{ key, bytes }>`. Key = SHA-256 of `model|voice|style|text`, hex. Lookup order: in-memory map → IndexedDB (`hearthguard-speech`, store `clips`) → `synth`. Concurrent requests for the same key share one promise. Failures are not cached. Each real TTS call is logged (`console.info("[tts] synth", key)`) and counted (`stats().synthCalls`) so tests and logs can show repeats make no call.
- A store interface (`get/put`) so tests use an in-memory store; IndexedDB errors fall back to memory only.

### Hub playback (`actions/runner.ts`, `actions/player.ts`)
- The player gets `playBytes(id, bytes)` (decode an `ArrayBuffer`, same skip/blocked/mute behaviour as `play`), so speech uses the existing player without blob URLs.
- Runner deps gain `speech: { get(text) }`. A `speak` action routes exactly like `sound` (table in `actions/README.md`), with id `speak:<key>`, and is logged with `sound: "“<text>”"`. Mutes work as for sounds (pending mute, then real length + 2 s).
- **Critical read-aloud:** when a confirmed event has `rule.severity === "critical"` and the hub setting **Read critical alerts aloud** is on (default on, stored in `localStorage` per hub), the runner speaks the event's alert text on the hub **before** its other actions. The siren waits for the speech to finish, at most 8 s from the event (synthesis timeout); on failure or timeout the siren starts at once and the failure is logged. Push and the event write are not affected (they happen before `onConfirmed`).
- Alert text: `ConfirmedEvent` gains optional `alertText?: string`, set where the router already has it. Missing → `"<rule name> in the <room>."`.
- If the rule also has a `speak` action targeting the hub, both play (the read-aloud first).

### Phone delivery (`actions/nodeHandlers.ts`, command protocol)
- The hub sends `{ type: "speak", key }` first. A phone that has the key plays it and replies `played` / `skipped` / `blocked`; otherwise it replies `{ type: "need-audio" }`.
- On `need-audio` the hub sends the WAV as base64 in `speak-chunk { key, i, n, data }` commands of 16 KB each, sequentially, each acknowledged, then `speak { key }` again. Max 1 MB per clip; the phone keeps at most 20 clips (oldest dropped) in memory.
- The phone only accepts bytes that start with a RIFF/WAVE header and decode; anything else is `error`. No URLs are involved, so the sound URL policy is untouched.
- Results map to the existing log results (`played`, `skipped`, `blocked`, `offline`, `error`). The 5 s per-command timeout stays; the transfer as a whole may take longer.

### UI
- **Rules editor** (`ui/hub/rules/ActionsPicker.tsx`): **Add spoken phrase** next to **Add sound**. A row has a text input (placeholder "Off the counter!", max 120), the same "on" select, ▶ preview (speaks on the hub via the cache), and ×. Counts toward `MAX_ACTIONS`.
- **Hub**: a **Read critical alerts aloud** toggle near the sound controls (`SoundBanners.tsx` area), default on.
- **Alerts view** (`ui/alerts/AlertDetail.tsx`): **Read aloud** button when the event has alert text. Uses the same cache on that device. Disabled with a hint while the tab's sound is blocked (first click unlocks it).
- `?debug=actions` **Test actions** panel can fire a test `speak` too.

### Errors and limits
- TTS failure on a `speak` action: logged `error` with the reason; nothing else plays.
- Daily cap: at most 100 *new* syntheses per browser per day (cache hits free), counted in `localStorage`; over the cap the action is logged `error: "speech limit"`.

## Done when (from the queue item)

- A custom rule with `speak("Off the counter!", on: detecting device)` speaks on the Pixel node when it matches.
- A critical alert can be read aloud on the hub (automatic before the siren, and via Read aloud).
- Repeating the same phrase makes no new TTS call (unit test on the cache, plus the `[tts] synth` log in a live run).
- `firestore.rules` accepts the new action, and the rules tests pass.

## Left to the builder

File split inside `web/src/voice/`, exact UI copy and styling, IndexedDB helper shape, the chunk size within 8–64 KB, test layout.
