# P48 Text Assistants Eval Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A local Chrome page `tools/texteval` that grades the rule writer (≥40 cases) and the digest/Ask (≥20 cases) on Nano and 2-3 cloud models, with cost per answer, then act on what it finds.

**Architecture:** Pure, unit-tested modules (case types and validation, grading, judge prompt/parse, scoring, report) plus a thin DOM page like `tools/harness/src/main.ts`. The page imports the app's real prompts, `compactLog` and `parseRuleDraft`, and calls Firebase AI Logic through `createTextAssistant` with a forced mode.

**Tech Stack:** TypeScript, Vite, Vitest, Firebase JS SDK (`firebase/ai`), Chrome built-in AI (Nano).

**Spec:** `docs/superpowers/specs/2026-11-21-p48-text-assistants-eval-design.md`

## Global Constraints

- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P48` first.
- Never edit `tools/harness/**` (P46 holds it). Read-only imports from it are fine.
- No cloud call on the quota after **2026-11-24T07:59:00Z** (Mon 2026-11-23 23:59 PT). No eval traffic on `hearthguard-2026`.
- No live Remote Config change on `hearthguard-2026` without the owner's OK.
- Case text: English, no PII (invented rooms, generic people).
- Cases use a fixed `now` per run and `timeZone: "UTC"`.
- Judge: `gemini-3.8-flash`, temperature 0, JSON output. Pass = fixed checks pass and `faithful ≥ 4` and `complete ≥ 3`.
- Per-call timeout 60 s. Errors count as fails, listed apart.
- Page port 5181 (harness is 5180). Open it in its own Chrome window, never covering P46's harness tab.

## Review Focus

1. Nano becomes unavailable or downloads mid-run → those cases are errors with the message, the run continues, and the report counts them apart (Task 6: `runCase` test with a throwing assistant).
2. The judge returns non-JSON or out-of-range scores → judge error, case fails, never passes by default (Task 5: `parseJudge` tests).
3. A case names a room absent from its home or an unknown action/severity → validation fails at load, before any call (Task 2: `validateRuleCase` tests).
4. A quota run started after the deadline, or a cloud run on the main project without the box ticked → refused (Task 6: `cloudAllowed` tests).
5. A digest log long enough to be trimmed still grades against what the model saw (the compact text), and the judge gets the same text (Task 5: `judgePrompt` uses `CompactLog.text`).

---

### Task 1: Assistant mode and usage; exported event builder

**Files:**
- Modify: `web/src/inference/text/assistant.ts`, `web/src/inference/text/fixtures.ts`
- Test: `web/src/inference/text/assistant.test.ts`, `web/src/inference/text/fixtures.test.ts` (new)

**Interfaces:**
- Produces: `createTextAssistant(deps & { mode?: "device" | "cloud" })`. `"device"` → `InferenceMode.ONLY_ON_DEVICE`; `"cloud"` → `InferenceMode.ONLY_IN_CLOUD`; absent → today's behaviour (`forcedCloud`). `TextAnswer` gains `usage?: { inputTokens: number; outputTokens: number }` from `response.usageMetadata` (`promptTokenCount`, `candidatesTokenCount` plus `thoughtsTokenCount` if present, since thoughts are billed as output). Answers from `mode: "device"` have `source: "device"` when `inferenceSource` is missing.
- Produces: `export type EventSpec` (today's private `Spec`) and `export function eventFromSpec(now: number, s: EventSpec): EventDoc` in `fixtures.ts`; `demoEvents` uses it.

- [ ] **Step 1: Write failing tests** in `assistant.test.ts`: `"mode device uses ONLY_ON_DEVICE"` (asserts `getGenerativeModel` params `.mode === "only_on_device"`), `"mode cloud uses ONLY_IN_CLOUD"`, `"returns usage from usageMetadata incl. thoughts"` (`{promptTokenCount:100,candidatesTokenCount:20,thoughtsTokenCount:5}` → `{inputTokens:100,outputTokens:25}`), `"usage is undefined without usageMetadata"`. In `fixtures.test.ts`: `eventFromSpec` with `ago: 3_600_000` gives `createdAt.toMillis() === now - 3_600_000` and `sourceId === "src-living-room"` for room "Living room".
- [ ] **Step 2: Run** `npm --prefix web test -- src/inference/text` → the new tests FAIL.
- [ ] **Step 3: Implement** both changes.
- [ ] **Step 4: Run** `npm --prefix web test -- src/inference/text` → PASS; `npx --prefix web tsc --noEmit -p web` clean.
- [ ] **Step 5: Commit** `feat(P48): text assistant mode override and token usage`.

### Task 2: texteval scaffold, case types and validation

**Files:**
- Create: `tools/texteval/vite.config.ts` (copy of harness config: port 5181, envDir via `TEXTEVAL_ENV_DIR || HARNESS_ENV_DIR || web/`, no clip middleware, test include `src/**/*.test.ts`), `tools/texteval/tsconfig.json` (as harness, plus `"resolveJsonModule": true`), `tools/texteval/index.html` (skeleton; filled in Task 6), `tools/texteval/src/pricing.ts`, `tools/texteval/src/cases.ts`, `tools/texteval/src/cases.test.ts`
- Modify: `web/package.json` scripts: `texteval`, `texteval:quota` (`--mode quota`), `test:texteval` (same `ln -sfn` pattern as `harness`, pointing at `../tools/texteval/node_modules`); `.gitignore` adds `tools/texteval/node_modules`.

**Interfaces:**
- Produces in `cases.ts`:
  - `type Home = { id: string; sources: Source[] }`
  - `type ActionKey = "push" | "siren" | "escalate" | \`sound:${string}\``
  - `type RuleCase = { id: string; tag: string; sentence: string; home: string; expect: { ok: boolean; modality?: "visual"|"audio"; rooms?: string[] | "all"; actionsInclude?: ActionKey[]; actionsExclude?: ActionKey[]; severity?: Severity[]; cooldownSec?: number } }`
  - `type LogCase = { id: string; kind: "digest" | "ask"; events: Array<Omit<EventSpec,"ago"> & { agoMin: number }>; windowHours?: number; question?: string; expect: { mention: string[][]; notMention: string[]; dontKnow: boolean; facts: string } }`
  - `validateRuleCase(c: unknown, homes: Map<string, Home>): string[]` and `validateLogCase(c: unknown): string[]` (error messages, empty = valid). Rule: `expect.ok` true needs `modality`; every room in `rooms` exists in the home; sound names in `BUILTIN_SOUNDS`; severities in `SEVERITIES`. Log: `ask` needs `question`, `digest` needs `windowHours`; ids unique per file (checked by `validateAll`).
  - `validateAll(rules: unknown[], logs: unknown[], homes: unknown[]): string[]`
- Produces in `pricing.ts`: `PRICES` (harness's, plus extras), `costUsd(usage, model)` re-exported, `PRICES_CHECKED`.

- [ ] **Step 1: Write failing tests** `cases.test.ts`: a valid rule case → `[]`; room "Attic" not in home → error mentioning `Attic`; `ok: true` without modality → error; `sound:moo` → error; ask without question → error; duplicate ids → error.
- [ ] **Step 2: Run** `npm --prefix web run test:texteval` → FAIL.
- [ ] **Step 3: Implement** scaffold and `cases.ts`.
- [ ] **Step 4: Run** `npm --prefix web run test:texteval` → PASS (tsc + vitest).
- [ ] **Step 5: Commit** `feat(P48): texteval scaffold and case validation`.

### Task 3: Rule-writer cases (≥40)

**Files:**
- Create: `tools/texteval/cases/homes.json`, `tools/texteval/cases/rules.json`, `tools/texteval/src/data.test.ts`

**Interfaces:**
- Consumes: `validateAll`, `RuleCase`, `Home` (Task 2).
- `homes.json`: `default` (Living room camera+mic, Kitchen camera, Nursery mic, Hallway phone camera, Front door camera — sources with `modalities`), `small` (one Living room camera only, no mic), `flat` (Bedroom, Kitchen, Balcony cameras + Bedroom mic).

- [ ] **Step 1: Write `data.test.ts`**: `validateAll(rules, logs, homes)` is `[]` (logs may be `[]` until Task 4: import `logs.json` only once it exists, so start with rules + homes), `rules.length >= 40`, at least 8 cases with `expect.ok === false`, at least 8 audio, at least 5 with a sound action, at least 3 with `rooms: "all"`.
- [ ] **Step 2: Run** → FAIL (no file).
- [ ] **Step 3: Write the cases**, covering the spec's list (named room, implied room, audio, several rooms, whole home, every room, sound actions on detecting/all, real vs not-real emergencies, stated cooldown, room absent from home, audio rule on `small`, long/rambling, typos, must-reject). P37's live sentences are included as r01-r04.
- [ ] **Step 4: Run** `npm --prefix web run test:texteval` → PASS.
- [ ] **Step 5: Commit** `test(P48): 40+ rule-writer eval cases`.

### Task 4: Digest and Ask cases (≥20)

**Files:**
- Create: `tools/texteval/cases/logs.json`; Modify: `tools/texteval/src/data.test.ts`

- [ ] **Step 1: Extend `data.test.ts`**: logs valid, `logs.length >= 20`, ≥7 digest, ≥12 ask, ≥3 `dontKnow: true`, one empty-log digest, one log whose `compactLog(...).omitted > 0` (built via `eventFromSpec` at a fixed `now`), and every case's `compactLog` text contains each `mention` group's room words that are rooms (sanity: expectations are answerable from what the model sees).
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Write the cases** (spec's coverage list).
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `test(P48): 20+ digest and Ask eval cases`.

### Task 5: Grading, judge and report (pure)

**Files:**
- Create: `tools/texteval/src/grade.ts`, `grade.test.ts`, `judge.ts`, `judge.test.ts`, `report.ts`, `report.test.ts`

**Interfaces:**
- `type Check = { name: string; pass: boolean; detail?: string }`
- `gradeRule(c: RuleCase, home: Home, replyText: string): { pass: boolean; checks: Check[]; notes: string[] }` — uses `parseRuleDraft(replyText, home.sources, c.sentence)`. Check names: `ok`, `modality`, `rooms`, `action:<key>` / `no-action:<key>`, `severity`, `cooldown`. Rooms compared as a set of `roomKey`s of mapped sources, or `"all"`. For `expect.ok === false`, only `ok` is checked.
- `checkLog(c: LogCase, answer: string): Check[]` — names `mention:<first word>`, `not:<word>`, `dontKnow`, `length` (sentence count by `/[.!?](\s|$)/`: digest ≤ 4, ask ≤ 3), `plain` (no `**`, `#`, leading `- `). Word match case-insensitive on word boundaries.
- `judgePrompt(c: LogCase, logText: string, answer: string): string`; `JUDGE_SCHEMA` (cloud `ObjectSchema`: `faithful` int, `complete` int, `issue` string); `parseJudge(text: string): { ok: true; faithful: number; complete: number; issue: string } | { ok: false; error: string }` (scores must be integers 1-5).
- `type CaseResult = { target: string; caseId: string; suite: "rules" | "logs"; pass: boolean; error?: string; checks: Check[]; judge?: ...; answer: string; latencyMs: number; costUsd: number | null; judgeCostUsd: number | null }`
- `summarize(results: CaseResult[]): TargetSummary[]` (per target and suite: n, passed, errors, passRate, per-check pass rates, mean faithful/complete, mean cost per answer, p50/p90 latency); `disagreements(results, a: string, b: string): string[]` (case ids where pass differs); `toMarkdown(summaries, meta: { date: string; pricesChecked: string; judgeModel: string }): string`.

- [ ] **Step 1: Write failing tests**: `gradeRule` on a hand-written JSON reply for "tell me if the dog gets on the sofa" passes; a reply with `modality:"audio"` fails only `modality`; `understood:false` on a must-reject case passes; `rooms` `"all"` vs every-room reply passes; fenced ```json reply parses. `checkLog`: "Fallen" matches group `["fall","fallen"]`; `notMention:["fire"]` fails on "Fire in the kitchen"; "fireplace" does not trip `fire` (word boundary); 5 sentences fails digest `length`. `parseJudge`: valid → ok; `"nope"` → error; `faithful: 7` → error; `faithful: 4.5` → error. `judgePrompt` contains the log text, `facts` and the answer verbatim. `summarize`: 2 pass + 1 error → passRate 2/3, errors 1; costs average over non-null. `disagreements` returns ids differing.
- [ ] **Step 2: Run** `npm --prefix web run test:texteval` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(P48): texteval grading, judge and report`.

### Task 6: The page

**Files:**
- Create: `tools/texteval/src/run.ts`, `run.test.ts`, `tools/texteval/src/main.ts`, `tools/texteval/README.md`; Modify: `tools/texteval/index.html`

**Interfaces:**
- `QUOTA_END_MS = Date.parse("2026-11-24T07:59:00Z")`
- `cloudAllowed(env: "quota" | "main", now: number, mainTicked: boolean): { ok: true } | { ok: false; reason: string }`
- `runCase(assistant: TextAssistant, target: string, item: { suite: "rules"; c: RuleCase; home: Home } | { suite: "logs"; c: LogCase }, deps: { now: number; judge?: TextAssistant; priceModel?: string; timeoutMs?: number }): Promise<CaseResult>` — builds the prompt with the app's `ruleWriterPrompt(c.sentence, rooms)` + JSON mode (`RULE_DRAFT_JSON_SCHEMA`, `ruleDraftCloudSchema()`), or `digestPrompt`/`askPrompt` over `compactLog(events, { now, timeZone: "UTC" })` with `timeZone: "UTC"`; grades; for logs calls the judge with JSON mode (`JUDGE_SCHEMA`). Never throws: errors and timeouts become `error`.
- `estimateRun(targets, cases): { calls: number; usd: number }` (rough tokens: rules 900 in/120 out, logs 1500 in/150 out, judge 1800 in/80 out).
- Page: target checkboxes (Nano + model list from `PRICES` keys), suite select, repeats, Dry run, Run (sequential), live table, report, Copy as markdown, Download JSON, `window.__texteval = { config, lastRun }`. Shows env (`ENV` from `web/src/firebase/config`) and refuses per `cloudAllowed`. Judge assistant: `createTextAssistant({ mode: "cloud", cloudModel: () => "gemini-3.8-flash", ... })`.

- [ ] **Step 1: Write failing tests** `run.test.ts`: `cloudAllowed("quota", QUOTA_END_MS + 1, false)` → not ok; `("quota", QUOTA_END_MS - 1, false)` → ok; `("main", t, false)` → not ok; `("main", t, true)` → ok. `runCase` with a fake assistant that throws `"Nano unavailable"` → `{ pass: false, error: "Nano unavailable" }`; one that never resolves with `timeoutMs: 10` → error contains `timeout`; a fake judge returning `"garbage"` → `pass: false`, `error` mentions judge; a fake rule reply passing all checks → `pass: true` and `costUsd` from usage via `PRICES`.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** `run.ts`, then `main.ts`, `index.html`, `README.md` (how to run, env dir, quota cut-off, window rule).
- [ ] **Step 4: Run** `npm --prefix web run test:texteval` → PASS; start `npm --prefix web run texteval` and confirm the page loads and Dry run shows a count (no Run).
- [ ] **Step 5: Commit** `feat(P48): texteval page`.

### Task 7: Live runs

Driven through Chrome (Browser 1 lab profile for Nano if it allows localhost; otherwise the owner's profile), page in its own window, in quota mode with `TEXTEVAL_ENV_DIR=<main checkout>/web`.

- [ ] **Step 1:** Check https://aistudio.google.com/docs/pricing for a third text model; add it to `tools/texteval/src/pricing.ts` with the date, if one fits.
- [ ] **Step 2:** Run Nano (repeats 2), then each cloud model (repeats 1), all suites. Download each JSON to `tools/texteval/results/2026-11-2x-<target>.json`.
- [ ] **Step 3:** Copy the markdown report and disagreements into the P48 Log draft (kept for `/pick done`). Commit results `docs(P48): baseline eval results`.

### Task 8: Act on the results

- [ ] **Step 1:** For each failure cluster with a clear cause, add a unit test from the failing case in `web/src/inference/text/*.test.ts` or `web/src/ui/hub/rules/writeRule.test.ts`, see it fail, fix `prompts.ts` / `rulePrompt.ts` / `writeRule.ts`, see it pass.
- [ ] **Step 2:** Re-run the affected suites on the same targets; save as `-after` results; record before/after.
- [ ] **Step 3 (only if a non-default model wins for text):** add `text_model_name` (default `gemini-3.5-flash-lite`) to `remoteconfig.template.json` and read it in `defaultTextAssistant` with a test; ask the owner before any live Remote Config change.
- [ ] **Step 4:** `npm --prefix web test` and `npm --prefix web run test:texteval` → PASS; commit `fix(P48): ...`.
