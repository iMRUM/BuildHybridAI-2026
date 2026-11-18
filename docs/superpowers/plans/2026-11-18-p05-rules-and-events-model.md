# P05 Rules and Events Model Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Typed rules/events/presence model, 7 built-ins, pure engine helpers, Firestore persistence and member-only Firestore rules for Hearthguard.

**Architecture:** Pure modules in `web/src/rules/` (types, built-ins, merge, presence, cooldown, stillness) with jsdom unit tests; thin Firestore repos in `web/src/rules/` and `web/src/household/` tested against the emulators; `firestore.rules` extended with per-subcollection validators under `households/{hid}`.

**Tech Stack:** TypeScript 7, Vite 8, Vitest 5, Firebase JS SDK 13 (`firebase/firestore`), `@firebase/rules-unit-testing` 6, Firestore emulator.

**Spec:** `docs/superpowers/specs/2026-11-18-p05-rules-and-events-model-design.md` (read it whole before any task; it holds the field tables, role table and prompt text).

## Global Constraints

- You are already in this item's isolated worktree (`.worktrees/P05`). Do not create another worktree.
- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P05` first.
- Unit tests: `npm --prefix web test`. Emulator tests: `npm --prefix web run test:rules` (runs `vitest run test/ --no-file-parallelism` under the Firestore + Auth emulators). Run `npm --prefix web ci` once first (no `node_modules` yet).
- Emulator test files start with `// @vitest-environment node`, use projectId `hearthguard-2026`, Firestore `127.0.0.1:8080`, Auth `127.0.0.1:9099`.
- Firestore rules are authored inline following the `firebase:firestore-rules-creation` skill (load it before Task 5); the `firestore-rules-author` subagent cannot start in this build.
- Writes use `serverTimestamp()`; rules require timestamps `== request.time`.
- No new npm dependencies. No UI. No deploy (no `hosted:firebase` in touches).
- Run `tools/check-secrets.sh --staged` before each commit.
- Commit messages end with the two attribution lines from the session (Co-Authored-By / Claude-Session).

## Review Focus

1. **Legacy `"owner"` households** (all P03 households): code and rules must treat them as primary — owner can still write rules/settings. Test in Task 4 (code) and Task 5 (rules).
2. **Override for a built-in id with a typo** (`unattended_fire`): rules deny, `setBuiltinOverride` throws before writing. Tests in Tasks 5 and 6.
3. **Partial override write must not reset other fields**: setting `enabled:false` after `actions` were customised keeps the actions. Test in Task 6 (emulator) and Task 2 (merge).
4. **Two cameras in one room, one sees a person, the other doesn't**: room stays attended. Test in Task 3.
5. **Event already decided, second verdict arrives late** (`dismissed` → `confirmed`, or `cloud` overwritten): denied by rules. Test in Task 5.

---

### Task 1: Model types, validators and built-ins

**Files:**
- Create: `web/src/rules/model.ts`, `web/src/rules/builtins.ts`
- Test: `web/src/rules/model.test.ts`, `web/src/rules/builtins.test.ts`

**Interfaces:**
- Produces (`model.ts`):
  - `type Role = "primary" | "secondary"`; `type Severity = "info" | "warning" | "critical"`; `type Modality = "visual" | "audio"`; `type SoundTarget = "detecting" | "hub" | "all"`; `const BUILTIN_SOUNDS = ["bark","clap","siren","chime"] as const`
  - `type Action = {type:"push"} | {type:"sound"; sound: string; on: SoundTarget} | {type:"siren"} | {type:"escalate"}`; `const MAX_ACTIONS = 6`
  - `type SourceSelector = string[] | "all"`
  - `type RuleBase = { id; name; modality; detect; sources: SourceSelector; severity; actions: Action[]; cooldownSec: number; confirmInCloud: boolean; enabled: boolean }`
  - `type BuiltinRule = RuleBase & { kind:"builtin"; promptVersion: number; detectGroup?: "fire"; condition?: "unattended" | "attended"; stillForSec?: number }`
  - `type CustomRule = RuleBase & { kind:"custom" }`; `type Rule = BuiltinRule | CustomRule`
  - `type BuiltinOverride = { kind:"builtin"; enabled?: boolean; sources?: SourceSelector; actions?: Action[]; cooldownSec?: number }`
  - `type CustomRuleInput = Omit<CustomRule, "id" | "kind">`
  - `type DeviceVerdict = { match: boolean; confidence: number; personPresent: boolean; note: string; latencyMs: number }`; `type CloudVerdict = Omit<DeviceVerdict,"personPresent">`
  - `type EventStatus = "pending" | "confirmed" | "dismissed"`; `type Ack = { by: string; at: Timestamp; kind: "seen" | "false_alarm" }`
  - `type EventInput` = spec's event fields set at create (ruleId, ruleName, ruleKind, severity, modality, sourceId, sourceName, room, device, cloud, status, alertText, actions, unattended, snapshotPath, clipPath); `type EventDoc = EventInput & { id; createdAt; ack: Ack|null; notifiedAt; escalatedAt }`
  - `type SourceKind = "local"|"webrtc"|"rtsp"|"file"`; `type Source = { id; name; room; kind; modalities: ("video"|"audio")[] }`
  - `type PresenceDoc = { room: string; lastPersonSeenAt: number | null; lastSourceId: string | null }` (ms epoch in code; repo converts)
  - `type HouseholdSettings = { unattendedWindowSec: number; escalateAfterSec: number }`; `const DEFAULT_SETTINGS = { unattendedWindowSec: 120, escalateAfterSec: 60 }`
  - `function roomKey(room: string): string` — trim, lowercase, whitespace runs → `-`
  - `function validateActions(actions: unknown): string[]`; `function validateCustomRule(input: unknown): string[]` (empty array = valid)
- Produces (`builtins.ts`): `const BUILTINS: readonly BuiltinRule[]`, `const BUILTIN_IDS: readonly string[]`, `function isBuiltinId(id: string): boolean`, `const FIRE_DETECT: string`

- [ ] **Step 1: Write failing tests**

`model.test.ts`:
- `roomKey("  Living   Room ")` → `"living-room"`; `roomKey("Kitchen")` → `"kitchen"`.
- `validateActions([{type:"push"},{type:"sound",sound:"bark",on:"detecting"}])` → `[]`.
- `validateActions` returns non-empty for: not an array; 7 actions; `{type:"sound",sound:"bark",on:"phone"}`; `{type:"sound",sound:"",on:"hub"}`; `{type:"fly"}`; an action with extra key `{type:"push",x:1}`.
- `validateCustomRule` valid input: `{name:"Cat on the counter", modality:"visual", detect:"A cat standing on the kitchen counter", sources:"all", severity:"info", actions:[{type:"sound",sound:"bark",on:"detecting"}], cooldownSec:30, confirmInCloud:false, enabled:true}` → `[]`.
- Errors for: name `""`, name of 61 chars, detect of 301 chars, modality `"smell"`, severity `"high"`, cooldownSec `-1` and `86401` and `1.5`, sources `[]`-is-ok but `"some"` invalid, sources `[1]` invalid, confirmInCloud missing.

`builtins.test.ts`:
- `BUILTIN_IDS` equals `["unattended-fire","fire-attended","person-fallen","smoke-alarm","baby-crying","glass-breaking","call-for-help"]`.
- Each built-in: `kind "builtin"`, `promptVersion 1`, `sources "all"`, non-empty `detect`, `validateActions(actions)` is `[]`.
- Table values from the spec (severity, modality, confirmInCloud, cooldownSec, actions) asserted per id, e.g. `unattended-fire` → `critical, visual, true, 300, [{type:"push"},{type:"siren"},{type:"escalate"}]`, `condition:"unattended"`, `detectGroup:"fire"`; `fire-attended` → `warning, 900, [{type:"push"}]`, `condition:"attended"`; `person-fallen` → `stillForSec 30`, actions push+escalate.
- `glass-breaking` and `call-for-help` have `enabled:false`; the other five `enabled:true`.
- Both fire rules' `detect === FIRE_DETECT` and `FIRE_DETECT` contains `"including a candle"`.
- `isBuiltinId("unattended_fire")` is false.

- [ ] **Step 2: Run** `npm --prefix web ci && npm --prefix web test -- src/rules` → FAIL (modules missing).
- [ ] **Step 3: Implement** `model.ts` and `builtins.ts`. `detect` strings are copied verbatim from the spec's "First-draft detect prompts" list. `Timestamp` type import from `firebase/firestore` (type-only).
- [ ] **Step 4: Run** `npm --prefix web test -- src/rules` → PASS; `(cd web && npx tsc --noEmit)` → no errors.
- [ ] **Step 5: Commit** `feat(rules): typed model, validators and the 7 built-ins`.

### Task 2: Merge, cooldown and stillness

**Files:**
- Create: `web/src/rules/merge.ts`, `web/src/rules/cooldown.ts`, `web/src/rules/stillness.ts`
- Test: `web/src/rules/merge.test.ts`, `web/src/rules/cooldown.test.ts`, `web/src/rules/stillness.test.ts`

**Interfaces:**
- Consumes: Task 1 types, `BUILTINS`.
- Produces:
  - `effectiveRules(overrides: Record<string, BuiltinOverride>, customs: CustomRule[]): Rule[]` — built-ins in `BUILTINS` order (each field from the override if present, else default; overrides for unknown ids ignored), then customs sorted by name.
  - `rulesForSource(rules: Rule[], source: Source): Rule[]` — enabled; modality `visual` needs `"video"` in `source.modalities`, `audio` needs `"audio"`; `sources === "all"` or includes `source.id`.
  - `resolveFireRule(rules: Rule[], unattended: boolean): BuiltinRule | null` — the enabled fire-group built-in whose `condition` matches, else null.
  - `class CooldownGate { allow(rule: Pick<Rule,"id"|"cooldownSec">, sourceId: string, atMs: number): boolean }` — true and records when `atMs - last >= cooldownSec*1000` or no last.
  - `class StillnessTracker { observe(sourceId: string, match: boolean, atMs: number): void; isStill(sourceId: string, atMs: number, stillForSec: number): boolean; reset(sourceId: string): void }`

- [ ] **Step 1: Write failing tests**
- merge: no overrides → 7 rules equal to `BUILTINS`; override `{kind:"builtin", enabled:false}` on `baby-crying` changes only `enabled` (actions/cooldown remain defaults); override with `actions:[{type:"siren"}]` then separately the same object plus `enabled:false` keeps the siren action; override for `"nope"` ignored; customs appended after built-ins sorted by name.
- rulesForSource: video-only source gets no audio rules; `sources:["camA"]` rule applies to camA not camB; disabled rule excluded.
- resolveFireRule: unattended → `unattended-fire`; attended → `fire-attended`; with `unattended-fire` disabled, unattended → `null`.
- CooldownGate: cooldown 30 → allow at 0, deny at 29_999, allow at 30_000; separate per source; cooldown 0 always allows.
- StillnessTracker: matches at 0,10_000,20_000,30_000 → `isStill(…, 30_000, 30)` true, at 29_000 false; a `false` at 15_000 resets so `isStill` at 30_000 is false; unknown source false; per-source independence.

- [ ] **Step 2: Run** `npm --prefix web test -- src/rules` → FAIL.
- [ ] **Step 3: Implement** the three modules (run start = first match after a non-match or reset).
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(rules): effective rules merge, cooldown and stillness`.

### Task 3: Presence tracker

**Files:**
- Create: `web/src/rules/presence.ts`
- Test: `web/src/rules/presence.test.ts`

**Interfaces:**
- Consumes: `PresenceDoc`, `roomKey`.
- Produces: `class PresenceTracker { constructor(startedAtMs: number); observe(room: string, sourceId: string, personPresent: boolean, atMs: number): void; lastSeen(room: string): number | null; isUnattended(room: string, atMs: number, windowSec: number): boolean; restore(docs: PresenceDoc[]): void; dirtyRooms(atMs: number): PresenceDoc[]; markSaved(rooms: string[], atMs: number): void }`. Rooms are keyed by `roomKey(room)`; docs carry the display `room`. `const PRESENCE_SAVE_INTERVAL_MS = 15_000`.

- [ ] **Step 1: Write failing tests** (window 120):
- person seen at 0 → `isUnattended("Kitchen", 119_999, 120)` false, at 120_000 true.
- "Kitchen" and "kitchen " are the same room.
- Two cameras: camA `true` at 100_000, camB `false` at 110_000 → attended at 150_000 (a `false` never clears).
- Never seen, tracker started at 0: unattended false at 60_000, true at 120_000.
- `restore([{room:"Kitchen", lastPersonSeenAt: 50_000, lastSourceId:"camA"}])` on a tracker started at 100_000 → unattended at 170_000, attended at 169_999.
- dirtyRooms: after observe `true` at 1_000 → returns the Kitchen doc; after `markSaved(["Kitchen"], 1_000)` nothing is dirty; a further `true` at 5_000 is not dirty at 5_000 (saved < 15 s ago) but is dirty at 16_000. A room saved with `lastPersonSeenAt: null` (restored, never seen) becomes dirty immediately on its first sighting. Rule: dirty when never saved, or when `lastPersonSeenAt` differs from the saved value and (the saved value was null or `atMs - savedAt >= PRESENCE_SAVE_INTERVAL_MS`). Unattended-ness is derived by readers from `lastPersonSeenAt`, so the passage of time alone never makes a room dirty.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(rules): room presence tracker and unattended logic`.

### Task 4: Household roles, settings and member profile

**Files:**
- Modify: `web/src/household/household.ts`, `web/src/household/household.test.ts`, `web/test/household.emulator.test.ts`

**Interfaces:**
- Consumes: `Role`, `HouseholdSettings`, `DEFAULT_SETTINGS` from `../rules/model`.
- Produces: `type Household = { ownerUid: string; members: Record<string, Role>; anonymous: boolean; settings: HouseholdSettings }`; `function normaliseRole(v: unknown): Role | null` (`"owner"`/`"primary"` → `"primary"`, `"secondary"` → `"secondary"`, else null); `ensureHousehold` (same signature) now writes `members: {[uid]: "primary"}` and returns normalised members + settings merged over `DEFAULT_SETTINGS`; `updateSettings(db, hid, patch: Partial<HouseholdSettings>): Promise<void>` (updateDoc with dotted `settings.x` keys); `saveMemberProfile(db, hid, uid, profile: {displayName: string; email: string|null}): Promise<void>` (setDoc to `households/{hid}/members/{uid}` with `updatedAt: serverTimestamp()`).

- [ ] **Step 1: Update tests**: unit test expects create payload `members: {u1:"primary"}` and returned `settings` = defaults; an existing doc with `{u1:"owner"}` returns `{u1:"primary"}`; `normaliseRole("admin")` null. Emulator test expectation updated to `"primary"` and `settings` defaults.
- [ ] **Step 2: Run** `npm --prefix web test -- src/household` → FAIL.
- [ ] **Step 3: Implement.** Check `useHousehold` and its test still compile (type change only).
- [ ] **Step 4: Run** unit → PASS (emulator part runs after Task 5's rules land).
- [ ] **Step 5: Commit** `feat(household): primary/secondary roles, settings and member profiles`.

### Task 5: Firestore rules and rule tests

**Files:**
- Modify: `firestore.rules`, `web/test/firestore.rules.test.ts`

**Interfaces:**
- Consumes: the spec's data model, roles table, event write table, built-in ids.
- Produces: rules enforcing exactly the spec's "Data model" and "Roles summary".

Load `firebase:firestore-rules-creation` first. Rules structure from the spec's "Firestore rules" section. Key points the tests pin:
- Household create accepts `members == {uid:"primary"}` or `{uid:"owner"}`; optional `settings` absent at create. Update: only `settings` in `affectedKeys()`, caller primary, values ints in range (30–3600, 15–600). Delete denied.
- `isPrimaryOf(hid)` true for role `"primary"` or `"owner"`.
- Subcollections `members`, `sources`, `rules`, `events`, `presence` under `households/{hid}`; anything else under the household denied.
- Built-in id list in rules: `["unattended-fire","fire-attended","person-fallen","smoke-alarm","baby-crying","glass-breaking","call-for-help"]`.
- Event update: `cloud` only if `resource.data.cloud == null`; `status` change only from `"pending"` to `"confirmed"|"dismissed"`; `ack` only if `resource.data.ack == null`, with `ack.by == request.auth.uid`, `ack.at == request.time`, `ack.kind in ["seen","false_alarm"]`; `notifiedAt`/`escalatedAt` must be null at create and never in `affectedKeys()`.

- [ ] **Step 1: Write failing tests** (extend the file; seed with `env.withSecurityRulesDisabled` a household `h1` = `{ownerUid:"alice", members:{alice:"primary", sam:"secondary"}, ...}` and a legacy `h2` = `{members:{olga:"owner"}}`). One `it` per line:
  - household: create with `"primary"` ok; with `"owner"` ok; primary updates `settings.unattendedWindowSec` to 300 ok; to 10 denied; secondary updates settings denied; update of `members` denied; legacy owner olga updates `h2` settings ok.
  - members: sam writes own profile ok; sam writes alice's profile denied; non-member mallory writes own profile under h1 denied; extra key denied.
  - sources: alice create valid ok; sam create denied; mallory read denied; `kind:"usb"` denied; name 61 chars denied; alice delete ok.
  - rules: alice set override `unattended-fire` `{kind:"builtin", enabled:false, updatedAt}` ok; override id `unattended_fire` denied; override with extra key `detect` denied; delete built-in override denied; custom create valid ok; custom with `kind` changed to builtin on update denied; custom delete ok; sam write denied; 7 actions denied; olga (legacy) create custom on h2 ok.
  - events: alice create valid `pending` event ok; sam create denied; mallory read denied; create with `escalatedAt` set denied; create with client `createdAt` denied; alice update `cloud`+`status:"confirmed"` ok; then `status:"dismissed"` denied; then `cloud` overwrite denied; sam sets `ack` (`by:"sam"`, `at: serverTimestamp()`, `kind:"seen"`) ok; sam second `ack` denied; sam ack `by:"alice"` denied; sam updates `alertText` denied; alice updates `escalatedAt` denied; delete denied.
  - presence: alice write `presence/kitchen` ok; sam write denied; sam read ok; mallory read denied.
  - existing P03 tests keep passing (update the one that expects `"owner"`-only create and "denies update" to the new behaviour).
- [ ] **Step 2: Run** `npm --prefix web run test:rules` → new tests FAIL.
- [ ] **Step 3: Write the rules.** Update the header comment's data-model block to the spec's model.
- [ ] **Step 4: Run** `npm --prefix web run test:rules` → all PASS (including `household.emulator.test.ts` from Task 4).
- [ ] **Step 5: Commit** `feat(firestore): member-only rules for rules, events, sources, presence and members`.

### Task 6: Firestore repositories

**Files:**
- Create: `web/src/rules/rulesRepo.ts`, `web/src/rules/eventsRepo.ts`, `web/src/rules/presenceRepo.ts`, `web/src/rules/sourcesRepo.ts`
- Test: `web/test/rules.emulator.test.ts`

**Interfaces:**
- Consumes: Tasks 1–5.
- Produces:
  - `listRules(db, hid): Promise<Rule[]>` (reads `rules/`, splits overrides/customs, returns `effectiveRules`); `watchRules(db, hid, cb: (rules: Rule[]) => void): Unsubscribe`
  - `setBuiltinOverride(db, hid, id: string, patch: Omit<BuiltinOverride,"kind">): Promise<void>` — throws `Error("unknown built-in: <id>")` if `!isBuiltinId(id)`, throws on `validateActions` errors; `setDoc(..., {kind:"builtin", ...patch, updatedAt: serverTimestamp()}, {merge:true})`
  - `createCustomRule(db, hid, input: CustomRuleInput): Promise<string>` (throws `Error(errors.join("; "))` on validation errors); `updateCustomRule(db, hid, id, patch: Partial<CustomRuleInput>)` (validates merged result is not required; validates patch fields present); `deleteCustomRule(db, hid, id)` throws if `isBuiltinId(id)`
  - `createEvent(db, hid, input: EventInput): Promise<string>` (adds `createdAt: serverTimestamp(), ack:null, notifiedAt:null, escalatedAt:null`); `recordCloudVerdict(db, hid, eventId, cloud: CloudVerdict, status: "confirmed"|"dismissed", alertText?: string)`; `ackEvent(db, hid, eventId, uid, kind: "seen"|"false_alarm")`; `watchEvents(db, hid, cb: (events: EventDoc[]) => void, opts?: {limit?: number}): Unsubscribe` (orderBy createdAt desc, default limit 50)
  - `savePresence(db, hid, docs: PresenceDoc[]): Promise<void>` (batch; doc id `roomKey(room)`, `lastPersonSeenAt` as `Timestamp.fromMillis` or null, `updatedAt: serverTimestamp()`); `loadPresence(db, hid): Promise<PresenceDoc[]>`
  - `listSources(db, hid): Promise<Source[]>`, `saveSource(db, hid, source: Omit<Source,"id"> & {id?: string}): Promise<string>`, `deleteSource(db, hid, id)`

- [ ] **Step 1: Write failing emulator test** (pattern of `household.emulator.test.ts`: own app, anonymous sign-in, `ensureHousehold` first):
  - fresh household → `listRules` returns 7 rules equal to `BUILTINS`.
  - `setBuiltinOverride(…, "baby-crying", {actions:[{type:"siren"}]})` then `{enabled:false}` → listed `baby-crying` has `enabled:false` and actions `[{type:"siren"}]`.
  - `setBuiltinOverride(…, "unattended_fire", {enabled:false})` rejects with "unknown built-in".
  - create custom cat rule → appears in `listRules` with `kind:"custom"`; `updateCustomRule` cooldown 60 → reflected; `deleteCustomRule` → gone; `deleteCustomRule(…, "smoke-alarm")` rejects.
  - `createEvent` pending → `recordCloudVerdict(…, "dismissed")` → `ackEvent(…, "false_alarm")` → `watchEvents` delivers one event with `status:"dismissed"`, `ack.kind:"false_alarm"`; a second `recordCloudVerdict` rejects (rules).
  - `savePresence([{room:"Kitchen", lastPersonSeenAt: 1_700_000_000_000, lastSourceId:"camA"}])` → `loadPresence` returns the same values.
  - `saveSource` then `listSources` round-trip; `deleteSource` removes.
- [ ] **Step 2: Run** `npm --prefix web run test:rules` → FAIL.
- [ ] **Step 3: Implement** the four repos.
- [ ] **Step 4: Run** `npm --prefix web run test:rules` and `npm --prefix web test` and `npm --prefix web run build` → all PASS.
- [ ] **Step 5: Commit** `feat(rules): Firestore repositories for rules, events, presence and sources`.
