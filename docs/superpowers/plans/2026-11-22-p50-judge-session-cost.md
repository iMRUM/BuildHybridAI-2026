# P50 Judge-Session Cost Model and Caps Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Log the cost of every cloud call, cap every cloud call per browser with Remote Config limits and a kill switch, measure a judge session and a household-day on the quota build, and set the accepted limits on `hearthguard-2026`.

**Architecture:** A small `web/src/inference/cost/` module holds the price table (shared with the harness) and a per-day ledger in localStorage. `CloudCaps` gains configurable limits (Remote Config, via `loadCloudConfig`) and a peek/count pair so the text assistants can check before a call and count only cloud answers. Measurement and console settings are manual steps driven through Chrome.

**Tech Stack:** TypeScript, Vite, React, Vitest, Firebase AI Logic web SDK, Remote Config.

**Spec:** `docs/superpowers/specs/2026-11-22-p50-judge-session-cost-design.md`

## Global Constraints

- Quota project `fbailogic26vrt-3058`: hosting only, never functions; nothing runs there after Mon 2026-11-23 23:59 PT.
- Hosted quota pages open in the owner's Chrome profile (Browser 2), not the lab profile.
- Nothing is published to `hearthguard-2026` (Remote Config, console quotas, budget) until the owner accepts the numbers (Task 6).
- Never disable billing on any project.
- No secrets or PII in the repo (`QUOTA_ACCOUNT` comes from the environment).
- A judge's honest session must never hit a cap: browser caps at least 10x a no-Nano judge session; per-user RPM at least 3x the busiest measured minute.
- Tests: `npm --prefix web test` (Vitest) and `npm --prefix web run build` must pass after each code task.

## Review Focus

1. Corrupt or out-of-range Remote Config values (`"0"`, `"-5"`, `"abc"`, empty) → code defaults, never a cap of 0 by accident. (`cloud_enabled` false is the only way to stop cloud calls.) Test in Task 2.
2. Day rollover: yesterday's ledger and counts must not count today. Test in Tasks 1 and 2.
3. A Nano-capable hub at the cap keeps answering on device instead of failing. Test in Task 3.
4. Blocked localStorage (private mode, quota): the ledger and caps must not throw. Test in Task 1.
5. TTS refused by the cap: the speech cache's existing fallback is used and no exception escapes. Test in Task 4.

---

### Task 1: Price table and cost ledger

**Files:**
- Create: `web/src/inference/cost/prices.ts`, `web/src/inference/cost/ledger.ts`, `web/src/inference/cost/index.ts`
- Create: `web/src/inference/cost/ledger.test.ts`
- Modify: `tools/harness/src/pricing.ts` (import `PRICES`, `PRICES_CHECKED` and `costUsd` from the web module; keep `ESTIMATE`/`estimateCall` there)
- Modify: `web/src/inference/cloud/verifier.ts` (`firebaseModelCall` records each call)

**Interfaces:**
- Produces:
  - `PRICES: Record<string, { inPerM: number; outPerM: number }>`, `PRICES_CHECKED: string`, `costUsd(usage: Usage, model: string): number` (throws on unknown model, as today), and `priceOrNull(usage, model): number | null` (no throw, for the app).
  - `type CostKind = "visual" | "audio" | "vision" | "checkin" | "digest" | "ask" | "ruleWriter" | "tts" | "text"`
  - `type CostEntry = { at: number; kind: CostKind; model: string; where: "device" | "cloud"; inputTokens: number; outputTokens: number; usd: number | null }`
  - `recordCost(e: Omit<CostEntry, "usd">, kv?: KV): void`, `costEntries(atMs: number, kv?: KV): CostEntry[]`, `costSummary(atMs: number, kv?: KV): { calls: number; cloudCalls: number; usd: number; byKind: Record<string, { calls: number; inputTokens: number; outputTokens: number; usd: number }> }`, `resetCost(kv?: KV): void`. Default `kv` = `browserKV()`. Storage key `hearthguard.costLedger`, shape `{ day, entries }`, at most 2000 entries a day (oldest dropped).
  - `installCostConsole(): void` sets `window.hearthguardCost = { summary, entries, reset }`; called from `web/src/main.tsx`. With `?costlog=1` each recorded entry is also `console.info("[cost]", entry)`.
  - `firebaseModelCall(ai: AI, opts?: { kind?: CostKind }): ModelCall`. Without `kind`, the kind comes from the first part's mime type: `image/*` → `"visual"`, `audio/*` → `"audio"`, none → `"text"`.

- [ ] **Step 1: Write failing tests** in `ledger.test.ts` with an in-memory `KV`:
  - `records and sums by kind`: two `visual` entries (1000 in / 100 out, `gemini-3.5-flash-lite`) and one device `ask` → `summary.calls === 3`, `cloudCalls === 2`, `byKind.visual.usd` ≈ `2 * (1000*0.3 + 100*2.5)/1e6`.
  - `unknown model costs null and is not summed`: entry with model `"x"` → `usd === null`, `summary.usd === 0`.
  - `a new day starts empty`: record at day 1, `costEntries(day2)` → `[]`.
  - `caps entries at 2000`: record 2001 → length 2000, first entry dropped.
  - `blocked storage never throws`: KV whose `get`/`set` throw → `recordCost` and `costSummary` do not throw.
- [ ] **Step 2: Run** `npm --prefix web test -- src/inference/cost` → FAIL (module missing).
- [ ] **Step 3: Implement** `prices.ts` (move the table from the harness, same values and comment, unchanged source URL and dates), `ledger.ts`, `index.ts`; point `tools/harness/src/pricing.ts` at it; make `firebaseModelCall` call `recordCost` after a successful response with its usage (0/0 when `usageMetadata` is missing). Add the TTS model's price only in Task 4.
- [ ] **Step 4: Run** `npm --prefix web test` and `npm --prefix web run build` → PASS (harness tests included).
- [ ] **Step 5: Commit** `feat(P50): cost ledger and shared price table`.

### Task 2: Configurable caps and the kill switch

**Files:**
- Modify: `web/src/inference/router/cap.ts`, `web/src/inference/router/cap.test.ts`
- Modify: `web/src/inference/cloud/config.ts` (+ its test file)
- Modify: `remoteconfig.template.json`

**Interfaces:**
- Produces:
  - `type CapLimits = { dailyCalls: number; dailyFrames: number; enabled: boolean }`; `DEFAULT_CAP_LIMITS = { dailyCalls: 500, dailyFrames: 300, enabled: true }` (values from today's constants, which stay exported for existing imports).
  - `setCapLimits(l: CapLimits): void`, `capLimits(): CapLimits` (module-level, read on every check).
  - `CloudCaps` keeps `tryVisionFrame`, `tryCall`, `counts`, and gains `canCall(atMs): boolean` (peek, no count) and `countCall(atMs): void` (count without checking). All checks use `capLimits()`; `enabled: false` → every `try*`/`canCall` returns false.
  - `class CapReachedError extends Error` with message `"Daily cloud limit reached on this device. Try again tomorrow."` (exported from `cap.ts`).
  - `resolveCapLimits(raw: { calls?: string; frames?: string; enabled?: string }): CapLimits`: a value counts only if it is a positive integer string (`/^\d+$/` and > 0); `enabled` is false only for `"false"`; anything else falls back to the default.
  - `loadCloudConfig` reads Remote Config keys `cloud_daily_calls`, `cloud_daily_frames`, `cloud_enabled` (defaults set in `rc.defaultConfig` from `DEFAULT_CAP_LIMITS`) and calls `setCapLimits(resolveCapLimits(...))`; on failure it leaves the defaults.
  - `remoteconfig.template.json` gains the three parameters with default values `500`, `300`, `true` and plain descriptions (no em dashes). Final values are set in Task 6.

- [ ] **Step 1: Write failing tests:**
  - `cap.test.ts`: `limits come from setCapLimits` (set `dailyCalls: 2` → third `tryCall` false); `disabled refuses everything` (`enabled:false` → `tryCall`, `tryVisionFrame`, `canCall` false); `canCall does not count` (`canCall` twice, `counts().calls === 0`); `countCall counts past the limit` (no throw); `next day resets` with limit 1. Reset limits in `afterEach`.
  - `config.test.ts`: `resolveCapLimits` table: `{calls:"50"}` → 50; `"0"`, `"-5"`, `"abc"`, `""`, `undefined` → 500; `frames:"20"` → 20; `enabled:"false"` → false; `"no"`, `undefined` → true.
- [ ] **Step 2: Run** `npm --prefix web test -- src/inference/router/cap src/inference/cloud` → FAIL.
- [ ] **Step 3: Implement** the interfaces above.
- [ ] **Step 4: Run** `npm --prefix web test` and `npm --prefix web run build` → PASS (existing router tests unchanged).
- [ ] **Step 5: Commit** `feat(P50): Remote Config cap limits and cloud kill switch`.

### Task 3: Text assistants under the cap

**Files:**
- Modify: `web/src/inference/text/assistant.ts` (+ its test file)
- Modify: callers that pass a purpose (digest, Ask, rule writer) so the ledger kind is right: `web/src/ui/hub/digest/*`, `web/src/ui/hub/rules/writeRule.ts` (or wherever `ask` is called; find with `grep -rn "\.ask(" web/src`)

**Interfaces:**
- Consumes: `CloudCaps.canCall/countCall`, `CapReachedError` (Task 2); `recordCost`, `CostKind` (Task 1).
- Produces: `AskOptions` gains `kind?: CostKind` (default `"text"`); `createTextAssistant` deps gain `caps?: Pick<CloudCaps, "canCall" | "countCall">` (default `new CloudCaps(browserKV())`) and `now?: () => number` (default `Date.now`).
  - Before the call: if `!caps.canCall(now())`: forced cloud → throw `CapReachedError`; otherwise build the model with `InferenceMode.ONLY_ON_DEVICE` (Nano still answers; with no Nano the SDK error surfaces as today).
  - After the answer: `recordCost({ kind, model: source === "device" ? "nano" : cloudModel(), where: source === "device" ? "device" : "cloud", inputTokens, outputTokens })` using `response.usageMetadata` when present (else 0); if source is `cloud` or `unknown`, `caps.countCall(now())`.
- The UI shows `CapReachedError`'s message where it already shows an assistant error (check each caller shows `err.message`; if one shows a fixed string, make it show this message for `CapReachedError`).

- [ ] **Step 1: Write failing tests** (fake `generate` that records the mode it was given):
  - `under the cap uses PREFER_ON_DEVICE and counts a cloud answer` → `countCall` called once.
  - `a device answer is not counted` (`inferenceSource: "on_device"`).
  - `at the cap a Nano hub goes device-only` → mode `ONLY_ON_DEVICE`, no throw.
  - `at the cap with nano=off throws CapReachedError` and `generate` is not called.
  - `records the ledger kind` (`kind: "ask"` → entry kind `ask`).
- [ ] **Step 2: Run** `npm --prefix web test -- src/inference/text` → FAIL.
- [ ] **Step 3: Implement**, and pass `kind` from the digest (`"digest"`), Ask (`"ask"`) and rule writer (`"ruleWriter"`) call sites.
- [ ] **Step 4: Run** `npm --prefix web test` and `npm --prefix web run build` → PASS.
- [ ] **Step 5: Commit** `feat(P50): text assistants respect the daily cloud cap`.

### Task 4: Check-in classifier and TTS under the cap

**Files:**
- Modify: `web/src/checkin/cloudCheckin.ts` (+ test), `web/src/voice/tts.ts`, `web/src/voice/index.ts` (+ `web/src/voice/cache.test.ts` or a new `tts.test.ts`)
- Modify: `web/src/inference/cost/prices.ts` (TTS price)

**Interfaces:**
- Consumes: Tasks 1 and 2.
- Produces:
  - `firebaseCheckinIO` builds its call with `firebaseModelCall(ai, { kind: "checkin" })` and wraps `classify` with `guardCall(caps, now, fn)`.
  - `guardCall<T>(caps: Pick<CloudCaps, "tryCall">, now: () => number, fn: () => Promise<T>): Promise<T>` in `cap.ts`: `tryCall` false → reject with `CapReachedError`; else run `fn`.
  - `createFirebaseSynth(ai, voice?, deps?: { caps?: Pick<CloudCaps,"tryCall">; now?: () => number })`: each synth goes through `guardCall`, and after a response records `{ kind: "tts", model: TTS_MODEL, where: "cloud", ...usageMetadata }`.
  - `PRICES["gemini-3.1-flash-tts-preview"]`: look up the current Standard price on https://ai.google.dev/gemini-api/docs/pricing (text in, audio out per 1M tokens) and record the date in the comment. If it can't be confirmed, leave it out: the ledger then shows `usd: null` for TTS and `docs/evidence/cost.md` says why.

- [ ] **Step 1: Write failing tests:** `guardCall rejects with CapReachedError and does not run fn when tryCall is false`; `guardCall runs fn when allowed`; `the speech cache falls back when synth is refused`: drive `createSpeechCache` with a synth that rejects with `CapReachedError` and assert it resolves through the cache's existing failure path (no unhandled rejection). Read `cache.ts` first to see what that path returns.
- [ ] **Step 2: Run** `npm --prefix web test -- src/checkin src/voice src/inference/router/cap` → FAIL.
- [ ] **Step 3: Implement.** Also call `void loadCloudConfig(app)` once in `sharedSpeech()` and `firebaseCheckinIO()`, so the limits and kill switch reach the alerts view and phone nodes.
- [ ] **Step 4: Run** `npm --prefix web test` and `npm --prefix web run build` → PASS.
- [ ] **Step 5: Commit** `feat(P50): check-in and TTS respect the daily cloud cap`.

### Task 5: Measure on the quota build

Manual and driven through Chrome (owner's profile, Browser 2). Must finish before Mon 2026-11-23 23:59 PT.

**Files:**
- Create: `docs/evidence/cost.md`, `docs/evidence/runs/cost-<mode>-<date>.json` (ledger exports)

- [ ] **Step 1: Build and deploy hosting only to the quota:** `npm --prefix web run build:quota`, then `npx -y firebase-tools@latest deploy --config firebase.quota.json --project quota --account "$QUOTA_ACCOUNT" --only hosting --force`. Expected: "Deploy complete" with `https://fbailogic26vrt-3058.web.app`. If `QUOTA_ACCOUNT` is unset, ask the owner to supply it (`! export QUOTA_ACCOUNT=...` is not persistent; pass it inline).
- [ ] **Step 2: Judge session with Nano.** Open `https://fbailogic26vrt-3058.web.app/?costlog=1`, `hearthguardCost.reset()`, continue as guest, start the hub, add the bundled clips as file sources one at a time and let each play once: fire, stove, cat (custom rule "cat on the kitchen counter → bark"), fall (with check-in), baby crying, smoke alarm, glass. Then one digest, one Ask ("Anything happen in the kitchen?"), one rule written in plain English, one spoken alert. Note the wall-clock duration and the busiest minute. Export `JSON.stringify(hearthguardCost.entries())` to `docs/evidence/runs/cost-session-nano-2026-11-22.json`.
- [ ] **Step 3: Same session with `?nano=off&costlog=1`** (accept cloud vision consent). Export to `cost-session-cloud-2026-11-22.json`.
- [ ] **Step 4: Household-day:** reset; hub idle with the webcam for 30 minutes, once with Nano and once with `?nano=off` and consent; export both; extrapolate x48 and compare with the cap ceiling (`dailyCalls` x the most expensive measured call).
- [ ] **Step 5: Write `docs/evidence/cost.md`:** per-kind tables (calls, tokens, $) for each run; $ per judge session (Nano / no Nano); $ per household-day (Nano / no Nano / worst case at the cap); busiest minute; proposed `cloud_daily_calls`, `cloud_daily_frames`, per-user RPM, Gemini API daily request limit and budget thresholds, each with the arithmetic behind it. Log a one-paragraph summary in the item's Log.
- [ ] **Step 6: Commit** `docs(P50): measured judge-session and household-day cost`.

### Task 6: Owner acceptance, then set and check on `hearthguard-2026`

- [ ] **Step 1: Ask the owner** (AskUserQuestion, "Approve" / "Not yet") to accept the proposed caps, RPM, daily quota and alert thresholds, showing the numbers from `cost.md`.
- [ ] **Step 2: Remote Config:** put the accepted values in `remoteconfig.template.json`, commit, and publish to `hearthguard-2026` with `npx -y firebase-tools@latest deploy --only remoteconfig --project hearthguard-2026`. Check: `npx -y firebase-tools@latest remoteconfig:get --project hearthguard-2026` shows the three values.
- [ ] **Step 3: Console (Chrome):** Cloud console → Firebase AI Logic API → Quotas & System Limits → "Generate content requests" per user per minute → set the accepted RPM. Gemini API (`generativelanguage.googleapis.com`) → per-day generate-content requests → lower to the accepted value if the console allows; if not, record that. Billing → Budgets → "hearthguard" → add the accepted thresholds. Read each value back and screenshot or note it.
- [ ] **Step 4: Check the cap in the app:** on `localhost` against `hearthguard-2026` (or the hosted app after the next deploy), set `localStorage` counts to the limit and confirm Ask with `?nano=off` shows "Daily cloud limit reached on this device. Try again tomorrow."
- [ ] **Step 5:** Record what was set and checked in `docs/evidence/cost.md`, `docs/firebase.md` (budget and quota lines) and the item Log; commit `docs(P50): caps and budget set on hearthguard-2026`.
