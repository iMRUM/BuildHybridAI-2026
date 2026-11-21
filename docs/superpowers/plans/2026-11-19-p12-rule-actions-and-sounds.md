# P12 Rule Actions and Sounds Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Confirmed events perform their rule's `sound` and `siren` actions on the hub and on phone nodes, with built-in and uploaded sounds.

**Architecture:** The router reports each confirmed event once (`onConfirmed`) and can mute a source's audio triggers (`muteAudio`). A hub-side action runner routes each sound to the hub's `SoundPlayer` or to a phone via a `play-sound` data-channel command. Uploads live in Storage plus a Firestore list.

**Tech Stack:** TypeScript, React 19, Vite, Vitest, Firebase JS SDK (Firestore, Storage), Web Audio, `@firebase/rules-unit-testing`.

**Spec:** `docs/superpowers/specs/2026-11-19-p12-rule-actions-and-sounds-design.md`

**Session instructions:** You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`). When you reach `superpowers:finishing-a-development-branch`, run `/pick done P12` first.

## Global Constraints

- Unit tests: `cd web && npm test`. Rules tests: `cd web && npm run test:rules` (starts emulators). Typecheck: `cd web && npx tsc --noEmit -p .`. Lint: `cd web && npm run lint` if the script exists.
- Built-in sounds: `bark`, `clap`, `siren`, `chime`, served from `/sounds/<name>.mp3`.
- Upload limit: size under 1 MB (`< 1_048_576` bytes). Content type matches `audio/(mpeg|wav|x-wav|ogg|webm|mp4|aac|x-m4a)`. Name 1..40 chars.
- Phone command timeout 5 s. Mute tail 2 s (`MUTE_TAIL_MS = 2000`). Siren limit 3 min (`SIREN_MAX_MS = 180_000`).
- Unknown or deleted sound id → `chime`, with a `console.warn`.
- English UI copy. No frames or audio leave the home for a sound action. Nothing is deployed in P12.

## Review Focus

- A hub tab reloaded with no click: `play` returns `blocked`, the runner logs it, the "Sound is off" banner shows, and an active siren starts as soon as sound is turned on.
- A phone that is offline, removed or doesn't answer within 5 s: logged as `offline`/`error`, never thrown, other targets still play.
- A file that is too big or not audio: rejected in the browser with a readable message before any upload.
- A rule pointing to a deleted upload: plays `chime`, does not fail silently.
- An event whose cloud confirm throws after fail-open: `onConfirmed` still fires exactly once per event id.

---

### Task 1: Router `onConfirmed` and `muteAudio`

**Files:**
- Modify: `web/src/inference/router/router.ts`
- Test: `web/src/inference/router/router.test.ts`

**Interfaces:**
- Produces (exported from `router.ts`):
  - `type ConfirmedEvent = { eventId: string; rule: Rule; source: Source; at: number }`
  - On `Router`: `onConfirmed(cb: (e: ConfirmedEvent) => void): () => void`
  - On `Router`: `muteAudio(sourceIds: string[], untilMs: number): void`. Sets each source's mute end to `untilMs` (replacing it, so a smaller value shortens it).

- [ ] **Step 1: Write failing tests** in `router.test.ts` (reuse the file's existing fakes):
  - `fires onConfirmed once for an event created confirmed` (no `confirmInCloud`): one call, `eventId` equal to the id `createEvent` returned, `rule.id` and `source.id` match.
  - `fires onConfirmed after recordCloudVerdict confirmed, not at pending create`
  - `fires onConfirmed after fail-open` (verifier returns `ok: false`)
  - `never fires onConfirmed for dismissed`
  - `fires nothing when createEvent rejects`
  - `fires once when confirm throws and the outer catch fails open again` (make `failOpenEvent` reject on the first call)
  - `fires onConfirmed for an audio event`
  - `a throwing listener does not break the router` (the next event still fires to a second listener)
  - `muteAudio drops audio events from the muted source until untilMs` (a decision is recorded with `kind: "audio"`, `outcome: "skipped"`, `reason: "own sound playing"`, and `classifyAudio` is not called). After `now() >= untilMs`, audio is handled again. Another source's audio is unaffected.
- [ ] **Step 2:** `cd web && npx vitest run src/inference/router/router.test.ts`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement.**
  - A `confirmedSubs` set and a `fired = new Set<string>()` guard per event id.
  - Call `emitConfirmed(id, rule, source)` after each confirmed `createEvent` (the 3 visual paths and the audio `write`), after `recordCloudVerdict(..., "confirmed")`, and after each successful `failOpenEvent`.
  - Wrap listeners in try/catch and record an `error` decision.
  - `muteUntil = new Map<string, number>()`, checked in `attach`'s `audio-event` handler before `audio.handle`.
- [ ] **Step 4:** Run the same command. Expected: PASS, and the whole file passes.
- [ ] **Step 5:** Commit `feat(p12): router reports confirmed events and mutes own-sound audio`.

### Task 2: Hub router port and adapter forward `onConfirmed` and `muteAudio`

**Files:**
- Modify: `web/src/ui/hub/routerPort.ts`, `web/src/ui/hub/routerAdapter.tsx`, `web/src/ui/hub/fakeRouter.ts`, `web/src/ui/hub/disconnectedRouter.ts`
- Test: `web/src/ui/hub/routerAdapter.test.tsx`

**Interfaces:**
- Consumes: Task 1's `ConfirmedEvent` and `Router.onConfirmed` / `Router.muteAudio`.
- Produces on `HubRouter` (optional members, so other fakes still type-check):
  - `onConfirmed?(cb: (e: ConfirmedEvent) => void): () => void`
  - `muteAudio?(sourceIds: string[], untilMs: number): void`
  - `ConfirmedEvent` is re-exported from `routerPort.ts`.

- [ ] **Step 1: Failing tests** in `routerAdapter.test.tsx`:
  - `forwards onConfirmed registered before the router is ready` (register, then resolve the lock and router; a fake inner router emits; the listener gets it)
  - `unsubscribe stops forwarding`
  - `muteAudio before ready is ignored, after ready reaches inner.muteAudio with the same args`
  - `stop() drops listeners`
- [ ] **Step 2:** `cd web && npx vitest run src/ui/hub/routerAdapter.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - The adapter keeps its own listener set and subscribes once to `inner.onConfirmed` when ready (the unsubscribe is pushed to `offs`).
  - `fakeRouter` stores listeners and exposes `emitConfirmed(e)` for tests.
  - `disconnectedRouter` implements both as no-ops.
- [ ] **Step 4:** Run `cd web && npx vitest run src/ui/hub && npx tsc --noEmit -p .`. Expected: PASS, no type errors.
- [ ] **Step 5:** Commit `feat(p12): hub router port exposes confirmed events and audio mute`.

### Task 3: Built-in sounds and `SoundPlayer`

**Files:**
- Create: `web/public/sounds/{bark,clap,siren,chime}.mp3`, copied from `git show P04-demo-footage-and-sounds-items-p04-demo-f:assets/sounds/<name>.mp3 > web/public/sounds/<name>.mp3`
- Create: `web/public/sounds/LICENSES.md` (the four rows copied from that branch's `assets/LICENSES.md`, with paths changed to the file names)
- Create: `web/src/actions/player.ts`
- Test: `web/src/actions/player.test.ts`

**Interfaces:**
- Produces:
  - `type SoundRef = { id: string; url: string }`
  - `type PlayResult = { result: "played"; durationMs: number } | { result: "skipped" } | { result: "blocked" }`
  - `const BUILTIN_SOUNDS_URL = (name: string) => \`/sounds/${name}.mp3\``
  - `type AudioCtxLike`: the subset of `AudioContext` used (`state`, `resume`, `decodeAudioData`, `createBufferSource`, `destination`, `onstatechange` via `addEventListener("statechange")`)
  - `class SoundPlayer`:
    - `constructor(opts?: { ctx?: () => AudioCtxLike; fetchBytes?: (url: string) => Promise<ArrayBuffer>; now?: () => number })`
    - `unlock(): Promise<void>`
    - `state(): "on" | "blocked"`
    - `onState(cb: (s: "on" | "blocked") => void): () => void`
    - `play(s: SoundRef, opts?: { loop?: boolean; maxMs?: number }): Promise<PlayResult>`
    - `stop(id?: string): void`
    - `isPlaying(id: string): boolean`
  - `function sharedPlayer(): SoundPlayer` (one lazily created instance per tab)

- [ ] **Step 1: Failing tests** with a fake `AudioCtxLike`:
  - `state is blocked while the context is suspended, on after unlock`, and `onState` fires once.
  - `play returns blocked when suspended and plays nothing`
  - `play returns played with the buffer duration in ms`
  - `a second play of the same id while playing returns skipped; a different id plays`
  - `after the source ends the same id plays again`
  - `loop with maxMs stops by itself after maxMs and reports durationMs = maxMs`
  - `stop(id) stops that sound; stop() stops all`
  - `decoded buffers are cached per id` (`fetchBytes` called once for two plays)
- [ ] **Step 2:** `cd web && npx vitest run src/actions/player.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement** `player.ts`. Create the context lazily on first use; `unlock()` calls `ctx.resume()`.
- [ ] **Step 4:** Same command. Expected: PASS. Also `ls -l web/public/sounds` shows 4 mp3 files and the LICENSES.md.
- [ ] **Step 5:** Commit `feat(p12): built-in sounds and Web Audio sound player`.

### Task 4: Sounds library: repo and Firestore and Storage rules

**Files:**
- Create: `web/src/actions/soundsRepo.ts`
- Modify: `firestore.rules` (new `match /sounds/{soundId}` inside `households/{hid}`), `storage.rules` (new `match /households/{hid}/sounds/{soundId}`)
- Test: `web/src/actions/soundsRepo.test.ts`, `web/test/firestore.rules.test.ts`, `web/test/storage.rules.test.ts`

**Interfaces:**
- Consumes: Task 3's `SoundRef` and `BUILTIN_SOUNDS_URL`; `BUILTIN_SOUNDS` from `rules/model.ts`.
- Produces:
  - `type SoundDoc = { id: string; name: string; path: string; contentType: string; size: number; createdAt: Timestamp | null; createdBy: string }`
  - `const MAX_SOUND_BYTES = 1_048_576`
  - `const SOUND_TYPE_RE = /^audio\/(mpeg|wav|x-wav|ogg|webm|mp4|aac|x-m4a)$/`
  - `validateSoundUpload(file: { size: number; type: string }, name: string): string[]`, returning English messages: `"Pick an audio file (MP3, WAV, OGG, WebM, M4A or AAC)."`, `"The file is too big: sounds must be under 1 MB."`, `"Give the sound a name (up to 40 characters)."`
  - `soundPath(hid: string, id: string): string`, which is `households/${hid}/sounds/${id}`
  - `uploadSound(db: Firestore, storage: FirebaseStorage, hid: string, uid: string, file: File, name: string): Promise<string>`: validate (throw on error), generate the id with `doc(collection(...)).id`, `uploadBytes` with `contentType`, then `setDoc` with `createdAt: serverTimestamp()`
  - `deleteSound(db, storage, hid, id): Promise<void>`: delete the doc, then the object (ignore `storage/object-not-found`)
  - `watchSounds(db, hid, cb: (s: SoundDoc[]) => void): Unsubscribe`
  - `createSoundResolver(deps: { getDoc: (id: string) => Promise<SoundDoc | null>; getUrl: (path: string) => Promise<string>; warn?: (msg: string) => void }): (id: string) => Promise<SoundRef>`: a built-in name returns `{ id, url: BUILTIN_SOUNDS_URL(id) }`; an upload returns its download URL (cached per id); a missing doc or failed URL returns chime and warns; results are cached
  - `firebaseSoundResolver(hid: string): (id: string) => Promise<SoundRef>` (uses `db`, `storage`, `getDownloadURL`)
- Rules:
  - Firestore `sounds/{soundId}`:
    - read: `isMemberOf(hid)`
    - create: `isPrimaryOf(hid)`, and keys exactly `name, path, contentType, size, createdAt, createdBy`, and `isText(name,1,40)`, and `path == "households/" + hid + "/sounds/" + soundId`, and `isIntIn(size,1,1048575)`, and `contentType.matches('audio/(mpeg|wav|x-wav|ogg|webm|mp4|aac|x-m4a)')`, and `createdAt == request.time`, and `createdBy == request.auth.uid`
    - update: false
    - delete: `isPrimaryOf(hid)`
  - Storage `households/{hid}/sounds/{soundId}`:
    - read: `isMember(hid)`
    - create: `isPrimary(hid)` and `resource == null` and `request.resource.size < 1048576` and `contentType.matches('audio/(mpeg|wav|x-wav|ogg|webm|mp4|aac|x-m4a)')`
    - update: false
    - delete: `isPrimary(hid)`

- [ ] **Step 1: Failing unit tests** (`soundsRepo.test.ts`, no emulator):
  - `validateSoundUpload` accepts `{size: 1_048_575, type: "audio/mpeg"}` with name "Dog"; rejects size 1_048_576, type `"video/mp4"`, an empty name and a 41-char name, each with its message.
  - The resolver returns `/sounds/bark.mp3` for `bark` without calling `getDoc`.
  - It returns an upload's URL and caches it (`getUrl` called once for two resolves).
  - A missing doc gives `{ id: "chime", url: "/sounds/chime.mp3" }` and calls `warn` once.
- [ ] **Step 2: Failing rules tests.**
  - Firestore: primary creates a valid sound doc (succeeds); a secondary creates one (fails); `size` 1048576 (fails); `contentType` `"image/png"` (fails); a wrong `path` (fails); update (fails); primary delete (succeeds); a member read (succeeds); a non-member read (fails).
  - Storage: primary uploads 10 bytes as `audio/mpeg` (succeeds); a secondary uploads (fails); `image/png` (fails); 1048576 bytes (fails); a second upload to the same path (fails); primary delete (succeeds); a member read (succeeds). Clean up the object paths in `beforeEach` like the existing snapshot cleanup.
- [ ] **Step 3:** Run `cd web && npx vitest run src/actions/soundsRepo.test.ts` (Expected: FAIL), then `cd web && npm run test:rules` (Expected: the new rules cases FAIL).
- [ ] **Step 4:** Implement `soundsRepo.ts` and both rules blocks. Keep the existing storage events block's `update, delete: false` unchanged.
- [ ] **Step 5:** Both commands again. Expected: PASS, including every existing rules test.
- [ ] **Step 6:** Commit `feat(p12): household sound uploads (repo, Firestore and Storage rules)`.

### Task 5: `play-sound` on the phone node

**Files:**
- Create: `web/src/actions/nodeHandlers.ts`
- Modify: `web/src/sources/webrtc/nodeSession.ts` (`NodeDeps.handlers`), `web/src/ui/node/NodeScreen.tsx`, `web/src/firebase/app.ts` (export `storageEmulatorOrigin`)
- Test: `web/src/actions/nodeHandlers.test.ts`, `web/src/ui/node/NodeScreen.test.tsx`, `web/src/sources/webrtc/nodeSession.test.ts`

**Interfaces:**
- Consumes: Task 3's `SoundPlayer` and `sharedPlayer`; `Handler` from `sources/webrtc/commands.ts`.
- Produces:
  - `storageEmulatorOrigin(): string | null` in `firebase/app.ts`: `http://${host}:9199` when emulators are on, else null
  - `type SoundUrlPolicy = { origin: string; bucket: string; emulatorOrigin: string | null }`
  - `isAllowedSoundUrl(url: string, p: SoundUrlPolicy): boolean`: true only for:
    - `${origin}/sounds/<name>.mp3`, or a relative `/sounds/...`
    - `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/...`
    - when `emulatorOrigin` is set, `${emulatorOrigin}/v0/b/${bucket}/o/...`
  - `playSoundHandler(player: SoundPlayer, policy: SoundUrlPolicy, onPlayed?: (sound: string, at: number) => void): Record<string, Handler>`. Command `{ type: "play-sound", sound: string, url: string }`. Replies:
    - `{ type: "played", durationMs }`
    - `{ type: "skipped" }`
    - `{ type: "blocked" }`
    - `{ type: "error", reason: "url not allowed" | <message> }`
  - `NodeDeps.handlers?: Record<string, Handler>`, merged as `{ ...PING_HANDLER, ...handlers }`

- [ ] **Step 1: Failing tests.**
  - `isAllowedSoundUrl`:
    - accepts `/sounds/bark.mp3` and `https://firebasestorage.googleapis.com/v0/b/hearthguard-2026.firebasestorage.app/o/households%2Fh%2Fsounds%2Fx?alt=media&token=t`
    - rejects `https://evil.example/x.mp3`, another bucket, the emulator URL when `emulatorOrigin` is null, and `javascript:` URLs
  - Handler:
    - a disallowed URL gives an `error` reply, and `player.play` is not called
    - a played sound gives `played` with `durationMs`, and `onPlayed` is called with `("bark", t)`
    - `skipped` and `blocked` pass through
  - `nodeSession.test.ts`: a custom handler passed in `handlers` answers its command type, and `ping` still answers.
  - `NodeScreen.test.tsx`: tapping Start calls `unlock()` on the injected player, and after `onPlayed` the screen shows `Played bark` with the time.
- [ ] **Step 2:** `cd web && npx vitest run src/actions/nodeHandlers.test.ts src/ui/node src/sources/webrtc/nodeSession.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - `NodeScreen` builds the handlers with `sharedPlayer()` and a policy:
    - `origin`: `location.origin`
    - `bucket`: the config's `storageBucket`
    - `emulatorOrigin`: `storageEmulatorOrigin()`
  - It passes the handlers into `NodeSession`.
  - The Start `onClick` calls `void player.unlock()` synchronously, before `session.start`.
  - The node keeps its last-played state in React and shows it as `Played <sound> · HH:MM`, next to "Last ping". For an upload, the sound label is its id; that is acceptable here.
  - Injecting the player for tests goes through the existing `Deps` type.
- [ ] **Step 4:** Same command. Expected: PASS.
- [ ] **Step 5:** Commit `feat(p12): phone node plays sounds on play-sound commands`.

### Task 6: Action runner

**Files:**
- Create: `web/src/actions/runner.ts`, `web/src/actions/phoneUrl.ts`
- Test: `web/src/actions/runner.test.ts`, `web/src/actions/phoneUrl.test.ts`

**Interfaces:**
- Consumes:
  - Task 1's `ConfirmedEvent`
  - Task 3's `SoundPlayer` and `SoundRef`
  - Task 4's resolver type `(id: string) => Promise<SoundRef>`
  - `Reply` from `sources/webrtc/commands.ts`
- Produces:
  - `toPhoneUrl(url: string, opts: { emulator: boolean; joinOrigin: string }): string`. When `emulator` is set and the URL's host is `127.0.0.1` or `localhost` on port 9199, its hostname is replaced by `new URL(joinOrigin).hostname`. Otherwise the URL is returned unchanged. A relative `/sounds/...` becomes `${joinOrigin}/sounds/...`.
  - `type PhoneTarget = { id: string; name: string; send(cmd: { type: string; [k: string]: unknown }): Promise<Reply> }`
  - `type ActionResult = "played" | "skipped" | "blocked" | "offline" | "error"`
  - `type ActionLogEntry = { at: number; eventId: string; ruleName: string; sound: string; device: string; result: ActionResult; reason?: string }` (`device` is `"Hub"` or the phone source's name)
  - `type RunnerDeps`:
    - `player: SoundPlayer`
    - `resolve: (id: string) => Promise<SoundRef>`
    - `phones: () => PhoneTarget[]`
    - `hubSourceIds: () => string[]` (the hub's `local` and `file` sources)
    - `mute: (sourceIds: string[], untilMs: number) => void`
    - `toPhoneUrl: (url: string) => string`
    - `now?: () => number`
    - `setTimer?`, `clearTimer?`
    - `sendTimeoutMs?: number` (default 5000)
  - `createActionRunner(deps: RunnerDeps)` returns:
    - `handle(e: ConfirmedEvent): Promise<void>`
    - `stopSiren(): void`
    - `ack(eventId: string): void` (stops the siren when that event is one it sounds for)
    - `siren(): { eventIds: string[]; until: number } | null`
    - `log(): ActionLogEntry[]` (newest first, at most 100)
    - `subscribe(cb: () => void): () => void` (fires on siren or log change)
    - `dispose(): void`
  - Constants `SIREN_MAX_MS = 180_000`, `MUTE_TAIL_MS = 2_000`.
- Routing:
  - `sound` with `on: "detecting"`: if `e.source.kind === "webrtc"`, the phone whose `id === e.source.id`; otherwise the hub.
  - `on: "hub"`: the hub.
  - `on: "all"`: the hub plus every phone.
  - `siren`: the hub plays `siren` with `loop: true, maxMs: SIREN_MAX_MS`.
  - `push` and `escalate` are ignored.
- Mute:
  - Before hub playback: `mute(hubSourceIds(), now + durationMs + MUTE_TAIL_MS)`. For a non-looping sound, `durationMs` isn't known before decoding, so mute after `play` resolves using the returned `durationMs`, and also mute for 10 s before calling `play`.
  - For a phone, mute that phone's id for 10 s before sending, then `now + durationMs + MUTE_TAIL_MS` on a `played` reply, or clear it with `mute([id], now)` on any other reply.
  - Siren: `mute(hubSourceIds(), until + MUTE_TAIL_MS)`. On stop: `mute(hubSourceIds(), now + MUTE_TAIL_MS)`.
- Siren:
  - A siren while one is active adds the event id and extends `until` to `now + SIREN_MAX_MS`; it does not restart the sound.
  - If `play` returns `blocked`, the siren stays active. When `player.onState` goes to `"on"` while the siren is active, the runner plays it then.
  - The siren ends on `stopSiren()`, `ack(id)` or `until`.

- [ ] **Step 1: Failing tests** (fake player, fake phones, fake timers):
  - `detecting on a webrtc source sends play-sound with the phone URL to that phone only`
  - `detecting on a local source plays on the hub`
  - `hub plays on the hub; all plays on the hub and every phone`
  - `a phone whose send rejects "channel closed" logs offline; one that times out after 5 s logs error "timed out"; the hub still plays`
  - `a detecting phone missing from phones() logs offline`
  - `a phone played reply mutes that phone until now + durationMs + 2000`
  - `hub playback mutes hub sources until now + durationMs + 2000`
  - `siren loops on the hub, a second siren event extends until without a second play call`
  - `ack of a sirened event stops the siren and shortens the mute to now + 2000`
  - `stopSiren stops it; it ends by itself at SIREN_MAX_MS`
  - `a blocked siren plays once the player turns on`
  - `a skipped play logs skipped`
  - `push and escalate actions do nothing`
  - `the log keeps the newest 100 entries`
  - `toPhoneUrl`:
    - rewrites `http://127.0.0.1:9199/v0/b/b/o/x` to `http://192.168.1.5:9199/v0/b/b/o/x` for joinOrigin `http://192.168.1.5:5173`
    - leaves `https://firebasestorage.googleapis.com/...` unchanged
    - makes `/sounds/bark.mp3` absolute
    - does nothing when `emulator` is false (except making the relative path absolute)
- [ ] **Step 2:** `cd web && npx vitest run src/actions/runner.test.ts src/actions/phoneUrl.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement `runner.ts` and `phoneUrl.ts`. Per action the targets run in parallel, and one failure doesn't stop the others.
- [ ] **Step 4:** Same command. Expected: PASS.
- [ ] **Step 5:** Commit `feat(p12): action runner routes sounds to hub and phones`.

### Task 7: Hub wiring: runner, banners, Sounds panel and Test actions panel

**Files:**
- Create:
  - `web/src/ui/hub/useActionRunner.ts`
  - `web/src/ui/hub/SoundBanners.tsx`
  - `web/src/ui/hub/SoundsPanel.tsx`
  - `web/src/ui/hub/TestActionsPanel.tsx`
- Modify: `web/src/ui/hub/HubScreen.tsx`, `web/src/ui/hub/hub.css`
- Test:
  - `web/src/ui/hub/useActionRunner.test.tsx`
  - `web/src/ui/hub/SoundBanners.test.tsx`
  - `web/src/ui/hub/SoundsPanel.test.tsx`
  - `web/src/ui/hub/HubScreen.test.tsx`

**Interfaces:**
- Consumes:
  - Task 2's `HubRouter.onConfirmed` and `muteAudio`
  - Task 3's `sharedPlayer`
  - Task 4's `watchSounds`, `uploadSound`, `deleteSound`, `validateSoundUpload` and `firebaseSoundResolver`
  - Task 6's `createActionRunner` and `toPhoneUrl`
  - `joinOrigin()` from `sources/webrtc/pairing.ts`
  - `createCustomRule` from `rules/rulesRepo.ts`
  - `WebRtcSource` from `sources/webrtc`
- Produces:
  - `useActionRunner(opts: { router: HubRouter; manager: HubSourceManager; hid: string; player?: SoundPlayer; resolve?: (id: string) => Promise<SoundRef> }): ActionRunner | null`
    - creates one runner per `router`
    - subscribes `router.onConfirmed` and disposes on unmount
    - `phones()` maps `manager.list()` filtered by `kind === "webrtc"` to `PhoneTarget` (`send` = the `WebRtcSource.send`)
    - `hubSourceIds()` are the `kind` `local` and `file` sources
    - `mute` = `router.muteAudio ?? noop`
    - `toPhoneUrl` uses `import.meta.env.DEV` (emulators) and `joinOrigin()`
  - `<SoundBanners player runner />`:
    - when `player.state()` is `blocked`, the banner reads `Sound is off in this tab: alarms and sounds can't play here.` with the button `Turn sound on`
    - while `runner.siren()` is active, an error banner reads `Siren sounding` with the button `Stop siren`
  - `<SoundIndicator player />` in the hub section head: `🔊 Sound on` or `🔇 Sound off` (title text explains)
  - `<SoundsPanel hid canEdit player resolve />`:
    - lists the built-ins (Bark, Clap, Siren, Chime) and the uploads
    - ▶ previews on the hub
    - upload form: name plus file input; validation messages show before upload
    - delete for uploads
    - hides upload and delete when `!canEdit`
  - `<TestActionsPanel hid runner sources />`:
    - **Create test rule** calls `createCustomRule` with name `Cat on the kitchen counter`, modality `visual`, detect `A cat is standing or sitting on the kitchen counter.`, sources `"all"`, severity `info`, `actions: [{ type: "sound", sound: <picked>, on: "detecting" }]`, cooldownSec 30, confirmInCloud false, enabled true
    - **Fire test action** (source, sound and target pickers) calls `runner.handle` with a synthetic event `eventId: "test-<now>"`
    - shows `runner.log()`
- HubScreen changes, in `HubBody`:
  - call `useActionRunner`
  - render `<SoundBanners>` at the top of `hub-banners`
  - add an effect: for each event in `evs` with `ack != null`, call `runner.ack(e.id)`
  - add a `Sounds` button next to `+ Add` that toggles `<SoundsPanel>`
  - render `<TestActionsPanel>` only when `new URLSearchParams(location.search).get("debug") === "actions"`
  - `document.addEventListener("pointerdown", () => player.unlock(), { once: true })` so any click unlocks

- [ ] **Step 1: Failing tests.**
  - `useActionRunner`:
    - `fakeRouter().emitConfirmed(e)` reaches the runner's `handle` (spy via an injected player)
    - unmount unsubscribes
  - `SoundBanners`:
    - a blocked player shows the copy above
    - clicking `Turn sound on` calls `unlock`
    - an active siren shows `Stop siren`, and clicking it calls `runner.stopSiren`
  - `SoundsPanel`:
    - a 2 MB file shows `The file is too big: sounds must be under 1 MB.` and does not call `uploadSound`
    - `canEdit=false` hides the upload form
  - `HubScreen`:
    - an acked event in the events stream calls `runner.ack`
    - the Test actions panel appears only with `?debug=actions`
- [ ] **Step 2:** `cd web && npx vitest run src/ui/hub`. Expected: the new tests FAIL.
- [ ] **Step 3:** Implement. Inject `player`, `resolve` and the repo functions through props with defaults, as the existing hub components already do. Keep the styling minimal; P15 restyles it.
- [ ] **Step 4:** `cd web && npm test && npx tsc --noEmit -p .`. Expected: all PASS, no type errors.
- [ ] **Step 5:** Commit `feat(p12): hub runs rule actions, sound banners, sounds and test panels`.

### Task 8: Docs and manual verification

**Files:**
- Create: `web/src/actions/README.md`
- Modify: `web/src/sources/webrtc/README.md` (replace "P12 hand-off" with a pointer to the `play-sound` command)

- [ ] **Step 1:** Write `actions/README.md`:
  - the flow (router `onConfirmed` → runner → hub player or phone `play-sound`)
  - routing rules, the mute window, siren behaviour
  - the upload limits and rules
  - the `?debug=actions` panel
  - that the Firestore and Storage rules are not deployed until the next deploying item
- [ ] **Step 2:** Run the full checks: `cd web && npm test && npm run test:rules && npx tsc --noEmit -p .`. Expected: all pass.
- [ ] **Step 3: Manual checks** (spec "Testing → Manual"). Start the emulators and the dev server; use P11's USB setup for the Pixel.
  1. Bark on the Pixel via the cat rule, with no repeat within 30 s.
  2. Siren on the hub for the unattended fire clip; it stops on "Seen it", and the decision log shows audio `skipped` during it.
  3. An uploaded sound fired on the Pixel.
  4. The sound-off banner after a reload.

  Record the results for the item Log. The Pixel checks need the owner's phone: ask the owner to run them, or record them as owed.
- [ ] **Step 4:** Commit `docs(p12): actions README`.
