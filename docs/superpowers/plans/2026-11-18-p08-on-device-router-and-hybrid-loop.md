# P08 On-device Router and Hybrid Loop Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Route every camera frame through one batched on-device Gemini Nano check, confirm serious matches in the cloud, route audio to the cloud, write events, and count every decision by where it ran.

**Architecture:** Pure modules (prompt/parse, queue, stats, caps, decisions, audio coordinator) under `web/src/inference/router/`, wired by `createRouter`, which takes injected runners, verifier and repos so it is testable with fakes. Browser/Firebase glue lives in `deviceModel.ts` and the `/debug/router` page.

**Tech Stack:** TypeScript, React 19, Vite, Vitest + Testing Library (jsdom), Firebase JS SDK 13 (`firebase/ai`, `firebase/firestore`).

**Spec:** `docs/superpowers/specs/2026-11-18-p08-on-device-router-and-hybrid-loop-design.md`

> You are already in this item's isolated worktree (`.worktrees/P08`). Do not create another worktree (skip `superpowers:using-git-worktrees`). When reaching `superpowers:finishing-a-development-branch`, run `/pick done P08` first, which closes the item and then finishes the branch.

## Global Constraints

- Firebase AI Logic only; on-device uses `InferenceMode.ONLY_ON_DEVICE`, cloud uses `ONLY_IN_CLOUD`. Never `PREFER_ON_DEVICE`.
- No frame reaches the cloud except (a) confirmation after an on-device match, or (b) cloud vision mode after consent, under the cap.
- Tests use fakes for model calls; the debug page and live verification use real calls. No mocked AI in the app path.
- `DEVICE_PROMPT_VERSION = 1`, `DEVICE_THRESHOLD = 0.5`, `STALE_MS = 12_000`, `DEVICE_TIMEOUT_MS = 30_000`, `CLOUD_CONCURRENCY = 2`, `RECENT_MATCH_MS = 120_000`, `VISION_INTERVAL_MS = 10_000`, `DAILY_CLOUD_FRAMES = 300`, `DAILY_CLOUD_CALLS = 500`, `ALARM_HOLD_MS = 6_000`, `LOG_SIZE = 200`, `LATENCY_WINDOW = 100`, `STATS_NOTIFY_MS = 250`, still-run gap reset `STILL_GAP_MS = 60_000`.
- UI and copy in English. Counter text: "N on-device checks · M cloud confirmations · K frames uploaded, all with cause".
- localStorage keys: `hearthguard.cloudVision` (consent), `hearthguard.cloudCaps` (daily counts). Every access wrapped in try/catch.
- Run tests from `web/`: `npx vitest run src/inference/router` (unit) and `npm test` (all). Build: `npm run build`.
- Commit messages end with:
  ```
  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_015CvHAXMRhWcV2EbyBWiEpH
  ```
  Run `../tools/check-secrets.sh --staged` before each commit.

## Review Focus

1. **Nano returns malformed JSON or omits a question** → the check counts as failed / that question unanswered, never as "no fire"; the router keeps running. (Task 1 tests, Task 8 test `failed check is counted and worker continues`.)
2. **The model hangs** (cold start, GPU stall) → the 30 s timeout frees the worker and later frames still get checked. (Task 8 test `device timeout frees the worker`.)
3. **Firestore write fails** (offline, rules reject) → logged as a decision with `outcome: "error"`, router keeps running, no unhandled rejection. (Task 8 test `event write failure is logged`.)
4. **Nano becomes available mid-session after consent** → consent cleared, router goes back to on-device; no frames go to the cloud after. (Task 8 test `nano returning ends cloud vision`.)
5. **`clip()` rejects** (`clip expired`) or audio call fails → logged, no event, no crash. (Task 6 test `clip failure is logged`.)

---

### Task 1: Batched device prompt, schema and parser

**Files:**
- Create: `web/src/inference/router/devicePrompt.ts`
- Test: `web/src/inference/router/devicePrompt.test.ts`

**Interfaces:**
- Consumes: `Rule`, `BuiltinRule` from `../../rules/model`; `FIRE_DETECT` from `../../rules/builtins`.
- Produces:
  ```ts
  export const DEVICE_PROMPT_VERSION = 1;
  export const DEVICE_THRESHOLD = 0.5;
  export type Question = { q: number; text: string; ruleIds: string[]; group: "fire" | null };
  export function buildQuestions(visualRules: Rule[]): Question[]; // fire group collapses to one; order: fire first, then the rest in input order; q from 1
  export function buildDevicePrompt(questions: Question[]): string;
  export const DEVICE_JSON_SCHEMA: object; // JSON Schema for responseConstraint
  export function deviceCloudSchema(): ObjectSchema; // same shape via firebase/ai Schema, for cloud vision
  export type DeviceAnswer = { q: number; match: boolean; confidence: number; note: string };
  export type ParsedDevice = { personPresent: boolean; answers: Map<number, DeviceAnswer> };
  export function parseDeviceReply(text: string, questions: Question[]): { ok: true; value: ParsedDevice; unanswered: number[] } | { ok: false; message: string };
  export function isDeviceMatch(a: DeviceAnswer | undefined): boolean; // match && confidence >= DEVICE_THRESHOLD
  ```

- [ ] **Step 1: Write failing tests** (`devicePrompt.test.ts`):
  - `buildQuestions collapses both fire rules into one question` — input `[unattended-fire, fire-attended, person-fallen]` from `BUILTINS` → 2 questions; q1 `{group:"fire", text: FIRE_DETECT, ruleIds:["unattended-fire","fire-attended"]}`, q2 `ruleIds:["person-fallen"]`.
  - `buildQuestions with no rules returns []`.
  - `prompt numbers every question and defines confidence and personPresent` — prompt contains `"1. " + FIRE_DETECT`, `"probability"`, `"personPresent"`, `"any person is visible"`.
  - `DEVICE_JSON_SCHEMA requires personPresent and answers` — `required` equals `["personPresent","answers"]`; answer item `required` equals `["q","match","confidence","note"]`.
  - `parses a valid reply` — `{"personPresent":false,"answers":[{"q":1,"match":true,"confidence":0.97,"note":"flames"}]}` → ok, `answers.get(1).match === true`, `unanswered` `[2]` for 2 questions.
  - `rejects non-JSON, missing personPresent, non-array answers` → `ok:false` each.
  - `ignores out-of-range q and keeps first duplicate` — q 9 dropped; two q1 entries → first kept.
  - `clamps confidence to 0..1 and truncates note to 120 chars`.
  - `isDeviceMatch` — `{match:true,confidence:0.5}` true; `0.49` false; `{match:false,confidence:0.99}` false; `undefined` false.
- [ ] **Step 2: Run** `npx vitest run src/inference/router/devicePrompt.test.ts` → FAIL (module missing).
- [ ] **Step 3: Implement** `devicePrompt.ts`. Prompt text per spec §"Batched on-device prompt and schema" (P02 lessons). Notes ≤ 12 words asked; parser truncates at 120 chars.
- [ ] **Step 4: Run** the same command → PASS.
- [ ] **Step 5: Commit** `feat(router): batched on-device prompt, schema and parser`.

### Task 2: Check queue

**Files:**
- Create: `web/src/inference/router/queue.ts`
- Test: `web/src/inference/router/queue.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export const STALE_MS = 12_000;
  export const RECENT_MATCH_MS = 120_000;
  export type QueueItem<T> = { sourceId: string; reason: "motion" | "heartbeat"; at: number; payload: T };
  export class CheckQueue<T> {
    constructor(now: () => number);
    push(item: QueueItem<T>): void;          // replaces the source's pending item; keeps the higher priority of old/new; enqueue order = first push time of the slot
    markMatch(sourceId: string, atMs: number): void;
    next(): QueueItem<T> | null;             // drops stale (now - at > STALE_MS) first, calling onDrop; then motion > heartbeat; then recent-match sources; then oldest enqueued
    clear(): void;                           // drops all pending via onDrop
    size(): number;
    onDrop: (item: QueueItem<T>, why: "stale" | "cleared") => void;
  }
  ```

- [ ] **Step 1: Write failing tests:**
  - `motion goes before heartbeat` (A heartbeat pushed first, B motion → next is B).
  - `newer frame replaces pending one from same source and keeps motion priority` (A motion at 1, A heartbeat at 2 → one item, reason `motion`, at 2).
  - `recent-match source goes first within a priority` (A, B heartbeat; `markMatch("B", now)` → B first; after `RECENT_MATCH_MS + 1` → A first by enqueue order).
  - `stale items are dropped and reported` (item at 0, now 12_001 → `next()` null, onDrop called with `"stale"`).
  - `clear drops all with "cleared"`.
- [ ] **Step 2: Run** `npx vitest run src/inference/router/queue.test.ts` → FAIL.
- [ ] **Step 3: Implement** `CheckQueue` with a `Map<sourceId, slot>`; `next()` scans (few cameras).
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(router): priority check queue`.

### Task 3: Router stats and decision log

**Files:**
- Create: `web/src/inference/router/stats.ts`
- Test: `web/src/inference/router/stats.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export type Where = "device" | "cloud";
  export type DecisionKind = "frame-check" | "confirm" | "audio" | "vision";
  export type Outcome = "match" | "no-match" | "confirmed" | "dismissed" | "undecided" | "failed"
    | "dropped" | "paused" | "capped" | "cooldown" | "no-rule" | "rejected" | "error" | "skipped";
  export type Decision = { at: number; where: Where; kind: DecisionKind; sourceName: string; room: string;
    ruleIds: string[]; outcome: Outcome; latencyMs: number | null; reason?: string; framesSent: number };
  export type Latency = { last: number | null; median: number | null; p95: number | null };
  export type RouterState = "starting" | "running" | "paused" | "cloud-vision" | "locked" | "stopped";
  export type StatsSnapshot = {
    state: RouterState; since: number; queueDepth: number;
    device: { checks: number; matches: number; failures: number; dropped: number; paused: number; latency: Latency };
    cloud: { confirmations: number; confirmed: number; dismissed: number; undecided: number; audio: number;
             vision: number; capped: number; tokens: number; latency: Latency };
    framesUploaded: { confirm: number; vision: number }; framesUploadedWithoutCause: 0;
    log: Decision[]; // newest first, max LOG_SIZE
  };
  export const LOG_SIZE = 200, LATENCY_WINDOW = 100, STATS_NOTIFY_MS = 250;
  export class RouterStats {
    constructor(now: () => number, schedule?: (fn: () => void, ms: number) => unknown);
    record(d: Decision): void;   // updates counters by (where, kind, outcome) — mapping table below
    addTokens(n: number): void;
    setState(s: RouterState): void; setQueueDepth(n: number): void;
    snapshot(): StatsSnapshot;   // returns the same object until something changes (for useSyncExternalStore)
    subscribe(cb: () => void): () => void; // throttled to STATS_NOTIFY_MS, trailing call guaranteed
  }
  export function counterText(s: StatsSnapshot): string;
  ```
  Counter mapping: `device/frame-check`: `checks++` for match|no-match|failed, `matches++` for match, `failures++` for failed, `dropped++`/`paused++` for those outcomes; latency only when `latencyMs !== null`. `cloud/confirm`: `confirmations++` and confirmed/dismissed/undecided. `cloud/audio`: `audio++`. `cloud/vision`: `vision++`, `capped++` for capped. `framesUploaded[confirm|vision] += framesSent`. `cooldown`, `no-rule`, `rejected`, `error`, `skipped` are log-only.

- [ ] **Step 1: Write failing tests:**
  - `counts device checks, matches and failures`.
  - `confirm outcomes split into confirmed / dismissed / undecided and add framesSent to framesUploaded.confirm`.
  - `vision decisions count as cloud, never as device checks`.
  - `median and p95 over last 100 latencies` (1..120 → window 21..120: median 70.5, p95 115; use nearest-rank p95 = value at ceil(0.95·n)).
  - `log is newest first and capped at 200`.
  - `snapshot identity is stable until a change`.
  - `subscribe is throttled to 250 ms with a trailing call` (fake schedule).
  - `counterText` → `"3 on-device checks · 1 cloud confirmation · 4 frames uploaded, all with cause"` (singular for 1).
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(router): decision stats and log`.

### Task 4: Cloud caps and consent

**Files:**
- Create: `web/src/inference/router/cap.ts`
- Test: `web/src/inference/router/cap.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export type KV = { get(k: string): string | null; set(k: string, v: string): void; remove(k: string): void };
  export function browserKV(): KV; // localStorage, each call try/catch; on failure behaves as empty and ignores writes
  export const VISION_INTERVAL_MS = 10_000, DAILY_CLOUD_FRAMES = 300, DAILY_CLOUD_CALLS = 500;
  export function localDay(atMs: number): string; // "YYYY-MM-DD" local time
  export class CloudCaps {   // persisted under "hearthguard.cloudCaps" as {day, frames, calls}
    constructor(kv: KV);
    tryVisionFrame(sourceId: string, atMs: number): boolean; // interval per source (in memory) + daily frames < 300 + calls < 500; on true consumes 1 frame and 1 call
    tryCall(atMs: number): boolean;                          // calls < 500; on true consumes 1
    counts(atMs: number): { frames: number; calls: number }; // resets when day changes
  }
  export type Consent = { givenAt: number } | null;
  export class VisionConsent { // "hearthguard.cloudVision"
    constructor(kv: KV);
    get(): Consent; give(atMs: number): void; clear(): void;
  }
  ```

- [ ] **Step 1: Write failing tests** (with an in-memory `KV`):
  - `vision frame admitted at most once per 10 s per camera` (t=0 true, 9_999 false, 10_000 true; other camera at 1 true).
  - `daily frame cap holds at 300` (300 admits on distinct cameras/times, 301st false).
  - `daily call cap holds at 500 across tryCall and vision`.
  - `counts reset on a new local day` and `counts survive a new CloudCaps on the same KV`.
  - `consent give/get/clear round-trips`.
  - `browserKV survives a throwing localStorage` (stub `getItem`/`setItem` to throw → `get` returns null, `set` does not throw).
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(router): cloud vision cap, daily budget and consent`.

### Task 5: Visual decisions

**Files:**
- Create: `web/src/inference/router/decisions.ts`
- Test: `web/src/inference/router/decisions.test.ts`

**Interfaces:**
- Consumes: Task 1 `Question`, `ParsedDevice`, `isDeviceMatch`; P05 `PresenceTracker`, `StillnessTracker`, `CooldownGate`, `resolveFireRule`, `rulesForSource`, `Rule`, `Source`, `HouseholdSettings`, `DeviceVerdict`.
- Produces:
  ```ts
  export const STILL_GAP_MS = 60_000;
  export type VisualCandidate = { rule: Rule; device: DeviceVerdict; unattended: boolean | null; localText: string };
  export type VisualOutcome = { candidates: VisualCandidate[]; skipped: { ruleIds: string[]; outcome: "cooldown" | "no-rule" }[]; anyMatch: boolean };
  export class VisualDecider {
    constructor(deps: { presence: PresenceTracker; stillness: StillnessTracker; cooldown: CooldownGate });
    decide(args: { source: Source; rules: Rule[] /* all household rules */; questions: Question[];
      parsed: ParsedDevice; at: number; latencyMs: number; settings: HouseholdSettings }): VisualOutcome;
  }
  export function localAlertText(rule: Rule, room: string, unattended: boolean | null, windowSec: number): string;
  ```
  Order inside `decide`: presence.observe → per question: fire group → `resolveFireRule(rulesForSource(rules, source), unattended)` (null → skipped `no-rule`); rule with `stillForSec` → gap reset (if `at − lastCheck(source) > STILL_GAP_MS` call `stillness.reset`) → `observe` → candidate only if `isStill`; others → candidate on match. Each candidate passes `cooldown.allow` or goes to skipped `cooldown`. `anyMatch` = any question matched. `device` = `{match, confidence, personPresent, note, latencyMs}` from that question's answer. `unattended` is non-null only for fire.
  `localAlertText`: fire unattended → `"Possible fire or smoke in the {room}, and no one has been seen there for {N} minutes."` (N = windowSec/60, "1 minute" singular, seconds if < 60: `"{s} seconds"`); fire attended → `"Possible fire or smoke in the {room}. People are in the room."`; otherwise `"{rule.name} in the {room}."`.

- [ ] **Step 1: Write failing tests** (real P05 classes, `BUILTINS` + one custom visual rule, source room "Kitchen", window 120 s, tracker started at 0):
  - `fire with nobody seen for the window → unattended-fire` (at 120_000, personPresent false) → one candidate `unattended-fire`, `unattended: true`.
  - `fire with person in the same frame → fire-attended`.
  - `fire with person seen by another camera in the room 10 s ago → fire-attended` (presence.observe("Kitchen","cam2",true, at−10_000) beforehand).
  - `fire rule not covering this camera → skipped no-rule` (unattended-fire `sources: ["other"]`).
  - `person-fallen needs an unbroken 30 s run`; `a gap over 60 s resets the run`.
  - `second match within cooldown is skipped cooldown`.
  - `custom rule match is a candidate with localText "<name> in the Kitchen."`.
  - `localAlertText` for 120 s → "2 minutes", 60 → "1 minute", 30 → "30 seconds".
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** (track `lastCheck` per source in the decider). **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(router): visual decisions (presence, fire, stillness, cooldown)`.

### Task 6: Audio coordinator

**Files:**
- Create: `web/src/inference/router/audio.ts`
- Test: `web/src/inference/router/audio.test.ts`

**Interfaces:**
- Consumes: `AudioTriggerEvent` from `../../triggers`; `CloudVerifier`, `decide`, `toCloudVerdict`, `CloudResult` from `../cloud`; `Rule`, `Source`, `CooldownGate`, `rulesForSource`.
- Produces:
  ```ts
  export const ALARM_HOLD_MS = 6_000;
  export type AudioWrite = { rule: Rule; result: Extract<CloudResult, { ok: true }> };
  export type AudioDeps = {
    classify: CloudVerifier["classifyAudio"]; tryCall: (at: number) => boolean;
    cooldown: CooldownGate; now: () => number; setTimer: (fn: () => void, ms: number) => unknown;
    write: (w: AudioWrite, source: Source) => Promise<void>;
    log: (d: Omit<Decision, "where" | "kind" | "framesSent"> & { where?: Where }) => void;
    addTokens: (n: number) => void;
    blobToBase64: (b: Blob) => Promise<string>;
  };
  export class AudioCoordinator {
    constructor(deps: AudioDeps);
    handle(source: Source, rules: Rule[], e: AudioTriggerEvent): void; // dedupe by `${source.id}|${e.at}`
  }
  ```
  Behavior: first event for a key → active audio rules via `rulesForSource`; none → ignore (no log). `tryCall` false → log `skipped` reason `"daily cloud cap"`. Else `clip()` at once, then `classify({rules, clip:{mimeType: blob.type, data, durationMs: 5000}, room, sourceName})`. Later events for the same key only update its `alarmPattern`. Each result: not ok → log `undecided` with reason; `decide` dismissed → log `no-match`; confirmed → cooldown (denied → log `cooldown`) → for `smoke-alarm` without a pattern yet: hold until `e.at + ALARM_HOLD_MS` (timer), then write if a pattern arrived else log `rejected` reason `"no alarm pattern"`; others write at once. Every result logs latency once per call (one `audio` decision per classify call with all ruleIds, outcome `match` if any confirmed else `no-match`/`undecided`), plus per-rule `cooldown`/`rejected`. Write failure → log `error`.

- [ ] **Step 1: Write failing tests** (fake classify returning set results, fake timers):
  - `one classify call per sound, deduped across the alarm-pattern follow-up`.
  - `baby-crying match is written at once`.
  - `smoke-alarm match with t3 already present is written at once`.
  - `smoke-alarm match without pattern waits and is written when the follow-up arrives within 6 s` (write happens at hold expiry with pattern set).
  - `smoke-alarm match with no pattern by 6 s is rejected`.
  - `standalone alarm-pattern event with a new at is classified`.
  - `undecided result writes nothing and logs the reason`.
  - `clip failure is logged` (clip rejects `RangeError("clip expired")` → log `error`, no classify).
  - `daily cap reached → skipped, no clip upload`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(router): audio routing with smoke-alarm pattern hold`.

### Task 7: Device model glue and fail-open repo helper

**Files:**
- Create: `web/src/inference/router/deviceModel.ts`
- Create: `web/src/inference/router/blob.ts`
- Modify: `web/src/rules/eventsRepo.ts` (add `failOpenEvent`)
- Test: `web/src/inference/router/deviceModel.test.ts`, `web/src/inference/router/blob.test.ts`, extend `web/src/rules/eventsRepo.test.ts`

**Interfaces:**
- Produces:
  ```ts
  // deviceModel.ts
  export type NanoAvailability = "available" | "downloadable" | "downloading" | "unavailable";
  export function nanoAvailability(g?: object): Promise<NanoAvailability>; // LanguageModel.availability({expectedInputs:[{type:"image"},{type:"text"}]}); missing API or throw → "unavailable"; unknown string → "unavailable". If URL has ?nano=off → "unavailable" (test toggle, spec Verification 4).
  export function downloadNano(onProgress: (pct: number) => void, g?: object): Promise<void>;
  export type FrameRunner = (args: { prompt: string; jpeg: Blob; timeoutMs: number }) => Promise<{ text: string; tokens: number | null }>;
  export const DEVICE_TIMEOUT_MS = 30_000;
  export function onDeviceRunner(ai: AI): FrameRunner;   // getGenerativeModel(ai, {mode: ONLY_ON_DEVICE, onDeviceParams:{createOptions:{expectedInputs:[image,text]}, promptOptions:{responseConstraint: DEVICE_JSON_SCHEMA}}}); generateContent([prompt, {inlineData:{mimeType:"image/jpeg", data}}]); timeout rejects TimeoutError
  export function cloudVisionRunner(ai: AI, model: () => string): FrameRunner; // ONLY_IN_CLOUD, responseSchema deviceCloudSchema(), temperature 0, withThinkingFallback; tokens from usageMetadata.totalTokenCount
  // blob.ts
  export function blobToBase64(b: Blob): Promise<string>; // no data: prefix
  export function framesFromBlobs(blobs: Blob[], at: number): Promise<Frame[]>; // atMs = at − (n−1−i)×500, mimeType "image/jpeg"
  // eventsRepo.ts
  export async function failOpenEvent(db: Firestore, hid: string, eventId: string, alertText: string): Promise<void>; // updateDoc {status:"confirmed", alertText: boundText(...)}
  ```
- [ ] **Step 1: Write failing tests:**
  - `nanoAvailability maps available/downloadable/downloading, missing API and throw to unavailable` (fake `g`).
  - `nanoAvailability honours ?nano=off` (set `window.history.replaceState` to `/?nano=off`).
  - `blobToBase64 drops the data: prefix`; `framesFromBlobs spaces atMs 500 ms ending at at`.
  - `failOpenEvent sets status confirmed and bounded alertText` — follow the existing `eventsRepo.test.ts` mocking style.
  - `onDeviceRunner` / `cloudVisionRunner` are not unit tested (thin SDK glue); they are exercised in Task 10.
- [ ] **Step 2: Run** `npx vitest run src/inference/router src/rules/eventsRepo.test.ts` → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Rules check:** run `npm run test:rules` and confirm it still passes (no rules change; `failOpenEvent`'s write is a status+alertText update from pending, already allowed). Add one case to the existing rules test file for `pending → confirmed` with `alertText` only and no `cloud`, if not already covered.
- [ ] **Step 6: Commit** `feat(router): Nano availability, frame runners, fail-open helper`.

### Task 8: `createRouter` orchestration

**Files:**
- Create: `web/src/inference/router/router.ts`, `web/src/inference/router/index.ts`
- Test: `web/src/inference/router/router.test.ts`

**Interfaces:**
- Consumes: Tasks 1–7; `Pipeline`, `FrameCandidate` from `../../triggers`; `LiveSource`; `CloudVerifier`.
- Produces:
  ```ts
  export type RouterRepos = {
    createEvent(input: EventInput): Promise<string>;
    recordCloudVerdict(id: string, cloud: CloudVerdict, status: "confirmed" | "dismissed", alertText?: string): Promise<void>;
    failOpenEvent(id: string, alertText: string): Promise<void>;
    savePresence(docs: PresenceDoc[]): Promise<void>;
    loadPresence(): Promise<PresenceDoc[]>;
  };
  export type RouterDeps = {
    repos: RouterRepos; verifier: CloudVerifier;
    device: FrameRunner; cloudVision: FrameRunner;
    availability: () => Promise<NanoAvailability>;
    kv: KV; now?: () => number; setTimer?: typeof setTimeout; clearTimer?: typeof clearTimeout;
    blobToBase64?: (b: Blob) => Promise<string>;
  };
  export type Attached = { source: LiveSource; pipeline: Pipeline };
  export type Router = {
    stats: RouterStats;
    start(): Promise<void>;              // restore presence; first availability check; poll every 60 s while not available
    stop(): void;
    attach(a: Attached): () => void;    // subscribes to frame-candidate and audio-event
    setRules(rules: Rule[]): void;
    setSettings(s: HouseholdSettings): void;
    availability(): NanoAvailability;
    onAvailability(cb: (a: NanoAvailability) => void): () => void;
    consent: { get(): Consent; give(): void; revoke(): void };
    lastFrame(sourceId: string): { personPresent: boolean; answers: DeviceAnswer[]; at: number } | null;
  };
  export function createRouter(deps: RouterDeps): Router;
  ```
  Flow (spec §Design): mode = `running` if available; else `cloud-vision` if consent; else `paused`. Candidate: paused → log `paused`, drop; cloud-vision → `CloudCaps.tryVisionFrame` false → log `capped`; else queue (cloud-vision frames use the same queue and the single worker, with `cloudVision` runner). Worker: one at a time; build questions from `rulesForSource(visual rules)`, plus the presence-only question set (empty questions → still run with `[]` so personPresent is asked) when any fire rule covers any source in that room; if no visual rules active anywhere → drop silently. Run with `DEVICE_TIMEOUT_MS`; parse; failure → log `failed` (device) / `undecided` (vision) and continue. Success → log `frame-check` (or `vision` with `framesSent: 1`) with outcome match/no-match; `VisualDecider.decide`; save dirty presence (errors logged); `pipeline.boost()` + `queue.markMatch` on any match; candidates → write: device path with `confirmInCloud` → `createEvent(pending)` → cloud pool (max 2): `tryCall` false → fail open with reason `"daily cloud cap"`; else `framesFromBlobs(candidate.recentFrames())` → `verifyVisual` → log `confirm` with `framesSent` = frames length → confirmed / dismissed via `recordCloudVerdict`, undecided → `failOpenEvent(localText)`. Device path without `confirmInCloud` → `createEvent(confirmed)`. Vision path → `createEvent({status:"confirmed", device:null, cloud:{match,confidence,note,latencyMs}})`. Any repo rejection → log `error`. Availability turning `available` → `consent.revoke()` and mode `running`; turning not available → `queue.clear()`, mode paused/cloud-vision. `stats.setQueueDepth` after each push/next.

- [ ] **Step 1: Write failing tests** with fake pipeline (an emitter you can fire `frame-candidate` / `audio-event` on, and a `boost` spy), fake source, in-memory repos, fake verifier, fake runners returning canned JSON, fake timers:
  - `unattended fire: device match → pending event → cloud confirmed → recordCloudVerdict confirmed` (counts: device.checks 1, cloud.confirmed 1, framesUploaded.confirm 3).
  - `person present in frame → fire-attended event`.
  - `cloud says no → dismissed`; `cloud undecided → failOpenEvent with local text`.
  - `daily call cap reached → fail open without cloud call`.
  - `motion candidate overtakes queued heartbeat while worker busy`.
  - `failed check is counted and worker continues`.
  - `device timeout frees the worker`.
  - `event write failure is logged`.
  - `match calls pipeline.boost`.
  - `nano unavailable without consent → paused, no runner calls, paused counted`.
  - `after consent → cloud vision at most once per 10 s per camera, event created confirmed with device null`.
  - `nano returning ends cloud vision` (consent revoked, next frame uses device runner).
  - `audio event goes to classifyAudio and writes a confirmed event`.
- [ ] **Step 2: Run** `npx vitest run src/inference/router/router.test.ts` → FAIL. **Step 3: Implement.** **Step 4: Run** all router tests → PASS.
- [ ] **Step 5: Commit** `feat(router): hybrid loop orchestration`.

### Task 9: UI pieces, debug page and single-hub lock

**Files:**
- Create: `web/src/inference/router/useRouter.ts`, `NanoPauseBanner.tsx`, `CloudVisionConsent.tsx`, `HybridCounter.tsx`, `hubLock.ts`, `debug/RouterDebugScreen.tsx`
- Create: `web/src/inference/router/firebaseRouter.ts` (real deps factory)
- Modify: `web/src/App.tsx` (route `debug/router`)
- Test: `web/src/inference/router/ui.test.tsx`, `web/src/inference/router/hubLock.test.ts`

**Interfaces:**
- Consumes: Task 8 `Router`, `createRouter`; Task 3 `counterText`, `StatsSnapshot`.
- Produces:
  ```ts
  export function useRouterStats(r: Router): StatsSnapshot;            // useSyncExternalStore
  export function useAvailability(r: Router): NanoAvailability;
  export function NanoPauseBanner(p: { router: Router; onDownload?: () => void }): JSX.Element | null; // null when available or in cloud vision
  export function CloudVisionConsent(p: { router: Router }): JSX.Element;
  export function HybridCounter(p: { router: Router }): JSX.Element;
  export function acquireHubLock(hid: string, locks?: LockManager): Promise<{ release(): void } | null>; // navigator.locks.request(`hearthguard-router-${hid}`, {ifAvailable:true}, ...) held until release; no navigator.locks → acquired (no guard)
  export async function createFirebaseRouter(hid: string): Promise<Router>; // getAI(app,{backend:new GoogleAIBackend(),useLimitedUseAppCheckTokens:true}); loadCloudConfig(app); createCloudVerifier; repos bound to db+hid; onDeviceRunner; cloudVisionRunner(ai, () => config.model); nanoAvailability; browserKV
  ```
  Copy: banner `"On-device AI isn't ready on this hub, so cameras are not being checked."`, buttons `"Download model"` (only when downloadable, shows `%`), `"Use cloud vision…"`. Consent dialog body: `"Frames from your cameras will be sent to Google's cloud model to check them, at most 1 frame every 10 seconds per camera and 300 frames a day. Sound checks already use the cloud. You can turn this off at any time."` Buttons `"Allow cloud vision"`, `"Not now"`; when active, a line `"Cloud vision is on"` with `"Turn off"`. Lock fail copy: `"The hub is already running in another tab."`

  Debug page (follow `TriggerDebugScreen` structure: `WithHousehold` wrapper, `Props` injection for tests): acquires the hub lock; loads sources via `SourceManager`, starts pipelines (skip `needs-input`), `router.attach` each; `watchRules(db, hid, rules => router.setRules(rules))` (it already returns effective rules; verify in `rulesRepo.ts`); household settings → `setSettings`; renders banner, consent, `HybridCounter`, state, queue depth, latencies, per-source tile (name, room, last personPresent, last answers), and the last 50 decisions (time, where badge, kind, source, rules, outcome, latency, reason). Link to `/debug/triggers` for adding sources.

- [ ] **Step 1: Write failing tests:**
  - `banner shows when unavailable and hides when available` (fake router).
  - `consent flow: Use cloud vision… → dialog → Allow calls router.consent.give; Turn off calls revoke`.
  - `HybridCounter renders counterText and latencies`.
  - `acquireHubLock returns null when another holder has it` (fake LockManager whose callback receives `null`).
  - `RouterDebugScreen shows "already running in another tab" when lock is null` (inject `lock` prop).
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** `npm test` → PASS; `npm run build` → success.
- [ ] **Step 5: Commit** `feat(router): debug page, pause banner, consent and hybrid counter`.

### Task 10: README and live verification

**Files:**
- Create: `web/src/inference/router/README.md`
- Modify: `docs/queue/items/P08-on-device-router-and-hybrid-loop.md` (Log — done by `/pick done`)

- [ ] **Step 1: README** — how P09 mounts the router (`createFirebaseRouter`, `attach`, components), counters' meaning, cloud-vision rules, caps, smoke-alarm hold, `?nano=off`, limits (in-memory stats, no snapshots).
- [ ] **Step 2: Live verification** (owner present for camera permission and App Check debug token; emulators running: `npx -y firebase-tools@latest emulators:start --only firestore,auth` from repo root; `npm run dev` in `web/`), using Chrome:
  1. Set household `unattendedWindowSec` to 30. Add file source `fire-unattended.mp4` in room "Kitchen" on `/debug/triggers`, no other Kitchen camera. On `/debug/router` wait ≥ 30 s. Expect decision log: device `frame-check` match → cloud `confirm` confirmed; Firestore emulator event `unattended-fire`, severity `critical`, status `confirmed`, `device.personPresent false`.
  2. Add the webcam as source in room "Kitchen", owner in view. Expect next fire match → `fire-attended` (warning) event.
  3. Counter shows device and cloud counts with latencies.
  4. Open `/debug/router?nano=off`: banner shows, decisions `paused`; Allow cloud vision → `vision` decisions ≥ 10 s apart per camera.
  5. Play `assets/demo/smoke-alarm.mp3` near the laptop mic (or as a mic source): check whether a T3 is reported; if not, remove the smoke-alarm hold and note it in the README and Log.
  Record results (with screenshots of the counter) for the item Log.
- [ ] **Step 3: Run** `npm test` and `npm run build` → PASS.
- [ ] **Step 4: Commit** `docs(router): readme and live verification notes`.
