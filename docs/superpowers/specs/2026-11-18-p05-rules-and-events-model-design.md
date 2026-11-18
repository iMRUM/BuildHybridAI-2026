# P05: Rules and events model (design)

Queue item: `docs/queue/items/P05-rules-and-events-model.md`. Project design: `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.2, §5.4, §5.6, §6.

## Instructions for the chain

- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P05` first, which closes the item and then finishes the branch.
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute docs/superpowers/specs/2026-11-18-p05-rules-and-events-model-design.md` in place of `superpowers:writing-plans`.

## Intent

P05 is the shared data layer. The inference router (P08), cloud verifier (P06), dashboard (P09), push (P10), actions (P12), escalation (P13) and rules editor (P15) all read and write these types. Getting the shapes right now saves the later items from reshaping each other's data. There is no UI in this item.

## Goals

- TypeScript types and Firestore read/write functions for households, members, sources, rules, events and presence.
- The 7 built-in rules, with first-draft `detect` prompts. Users can turn them on or off and change their sources, actions and cooldown, but cannot delete them.
- Custom rules can be created, edited and deleted (API level).
- Room presence and the "unattended" decision, in a pure module with unit tests.
- Firestore rules: every document is readable and writable only by members of its household, with the role and field limits below. Emulator rule tests for each.

## Non-goals

- No UI (P09, P15). No inference calls or the batched prompt wrapper (P06, P08). No capture code (P07). No push, escalation function or member invites (P10, P13). No Storage rules for snapshots (P10/P12).
- No Remote Config override of prompts in this item. Prompts carry a `promptVersion` so P08 can add the override (key `builtin_prompts`) without changing the model.

## Anti-goals

- A schema that forces later items to migrate data. Fields that P10/P13 will need (`ack`, `escalatedAt`, `notifiedAt`) are defined now, even though nothing writes them yet.
- Rules so loose that any signed-in user can read another household's events.
- Built-ins whose prompts get frozen into every household document.

## Approaches

1. **Household doc with a `members` role map, everything else in subcollections under `households/{hid}/` (chosen).** Each rule check is one `get()` of the household doc, which is cached per request. It matches the P03 base.
2. **Top-level collections with a `householdId` field.** Every rule check needs an extra lookup, and queries must always filter. No benefit with one household per owner.
3. **Save the full built-in definitions into each household.** Simple reads, but prompts can't be improved after a household is created, and "cannot delete" relies on the client alone.

The owner approved approach 1 with override docs for built-ins (2026-11-18).

## Data model

All paths are under `households/{hid}`, where `hid` is the owner's uid (P03).

### `households/{hid}`

| Field | Type | Notes |
|---|---|---|
| `ownerUid` | string | immutable, == `hid` |
| `members` | map uid → `"primary" \| "secondary"` | authority for access. Created as `{ownerUid: "primary"}`. Legacy value `"owner"` (P03 households) is read as `"primary"` by both code and rules. |
| `anonymous` | bool | immutable |
| `createdAt` | timestamp | immutable |
| `settings` | map, optional | `{ unattendedWindowSec: number (default 120, 30–3600), escalateAfterSec: number (default 60, 15–600) }` |

Updates: primaries may change `settings` only. Changes to `members` belong to P13 (invites) and stay denied here. `ownerUid`, `anonymous` and `createdAt` never change. Delete stays denied.

`ensureHousehold` (P03) changes to write `{uid: "primary"}`. The `Household` type becomes `members: Record<string, Role>` with `Role = "primary" | "secondary"`, normalising `"owner"` on read.

### `members/{uid}`

Profile for display in alerts and escalation. `{ displayName: string, updatedAt: timestamp }`. No email: the doc is readable by the whole household, so it holds no PII (amended 2026-11-18 during implementation; P13 decides where invite emails live). Only the member themself writes their own doc (doc id == `request.auth.uid`), and only when they are in the household's `members` map. Role lives only in the household map, never here. Any member reads.

### `sources/{sourceId}`

`{ name: string (1–60), room: string (1–40), kind: "local" | "webrtc" | "rtsp" | "file", modalities: ("video" | "audio")[], createdAt, updatedAt }`. Primaries create, update and delete. P07 owns everything that uses them. Room is a free-text label; `roomKey(room)` (trimmed, lowercased, spaces collapsed to `-`) is the presence key.

### `rules/{ruleId}`

One collection for both kinds. The engine merges code definitions with these docs.

**Built-in override** (doc id == built-in id, for example `unattended-fire`):
`{ kind: "builtin", enabled?: bool, sources?: string[] | "all", actions?: Action[], cooldownSec?: number, updatedAt }`. Only these keys (`hasOnly`); `kind` and `updatedAt` are required, the other four are each optional. Overrides are **partial**: `effectiveRules` merges field by field, so a missing field means that built-in's default. `setBuiltinOverride` writes with `merge: true`, so changing one field never resets another. A missing doc means "all defaults". The doc id must be one of the 7 known ids.

**Custom rule** (auto id):
`{ kind: "custom", name: string (1–60), modality: "visual" | "audio", detect: string (1–300), sources: string[] | "all", severity: "info" | "warning" | "critical", actions: Action[], cooldownSec: number (0–86400), confirmInCloud: bool, enabled: bool, createdAt, updatedAt }`.

`Action` is one of:
- `{ type: "push" }`
- `{ type: "sound", sound: "bark" | "clap" | "siren" | "chime" | string (uploaded file id), on: "detecting" | "hub" | "all" }`
- `{ type: "siren" }`
- `{ type: "escalate" }`

At most 6 actions per rule, and a rule's `sources` list holds at most 12 ids of 1–128 characters. The rules check each element of both lists (unrolled by index), and the code validators match.

Primaries create, update and delete custom rules. A built-in override can be created and updated, never deleted. `kind` never changes.

### `events/{eventId}`

| Field | Type | Written by |
|---|---|---|
| `ruleId`, `ruleName`, `ruleKind` | string | create |
| `severity` | `info \| warning \| critical` | create |
| `modality` | `visual \| audio` | create |
| `sourceId`, `sourceName`, `room` | string | create |
| `createdAt` | timestamp (== request.time) | create |
| `device` | `{ match, confidence, personPresent, note, latencyMs } \| null` | create (null for audio rules) |
| `cloud` | `{ match, confidence, note, latencyMs } \| null` | create or update, set once (null → value, never overwritten) |
| `status` | `"pending" \| "confirmed" \| "dismissed"` | create (`pending` when the rule confirms in the cloud, else `confirmed`), then one update: `pending` → `confirmed` or `dismissed`. `confirmed` and `dismissed` are final. `dismissed` = cloud said no (false alarm avoided). |
| `alertText` | string \| null | create or update |
| `actions` | Action[] | create |
| `unattended` | bool \| null | create (fire rules only) |
| `snapshotPath`, `clipPath` | string \| null | create or update |
| `ack` | `{ by: uid, at: timestamp, kind: "seen" \| "false_alarm" } \| null` | update, once, `by` == caller, `at` == request.time |
| `notifiedAt`, `escalatedAt` | timestamp \| null | Cloud Functions only (Admin SDK bypasses rules; clients may not set them) |

Primaries create events (the hub is signed in as a primary). After create, a primary may change only `cloud`, `status`, `alertText`, `snapshotPath`, `clipPath` and `ack`; a secondary may change only `ack` (`affectedKeys().hasOnly(...)`). `ack` can be set only while it is null. Deletes are denied (media retention is P10/P12; event docs stay).

### `presence/{roomKey}`

`{ room: string, lastPersonSeenAt: timestamp | null, lastSourceId: string | null, updatedAt: timestamp }`. Primaries write. A snapshot of the hub's in-memory tracker so other screens can show "Kitchen: nobody for 3 min" and a hub reload doesn't forget a person seen seconds ago.

## Roles summary

| | primary | secondary | non-member |
|---|---|---|---|
| read anything in the household | yes | yes | no |
| household `settings` | write | no | no |
| own `members/{uid}` profile | write | write | no |
| sources, rules, presence | write | no | no |
| events: create, update verdicts | yes | no | no |
| events: set `ack` | yes | yes | no |

## Built-in rules

Defined in `web/src/rules/builtins.ts` as constants with `promptVersion: 1`. `detect` is the per-rule line that P08 puts into its numbered batched prompt (visual) or P06 sends with the audio clip. P02 lessons applied: name small flames explicitly; `confidence` means P(match) and is defined by the wrapper, not here; `personPresent` is asked once at the top level by the wrapper, not per rule.

| id | name | modality | severity | confirmInCloud | cooldownSec | default actions | condition |
|---|---|---|---|---|---|---|---|
| `unattended-fire` | Unattended fire | visual | critical | true | 300 | push, siren, escalate | `fire`, room unattended |
| `fire-attended` | Fire or smoke (people present) | visual | warning | true | 900 | push | `fire`, room attended |
| `person-fallen` | Person fallen | visual | critical | true | 300 | push, escalate | still ≥ 30 s (`stillForSec: 30`) |
| `smoke-alarm` | Smoke alarm beeping | audio | critical | true (audio is always cloud) | 300 | push | — |
| `baby-crying` | Baby crying | audio | warning | true | 300 | push | — |
| `glass-breaking` | Glass breaking or loud crash | audio | warning | true | 120 | push | — |
| `call-for-help` | Someone calling for help | audio | critical | true | 120 | push, escalate | — |

Built-ins are enabled by default except `glass-breaking` and `call-for-help` (stretch, per §5.2).

**First-draft `detect` prompts:**

- **Fire (shared by `unattended-fire` and `fire-attended`):** "Any fire or smoke: an open flame of any size, including a candle, a lighter, a gas burner or a fireplace; burning objects or glowing embers; or smoke or haze rising or filling part of the room."
- **`person-fallen`:** "A person lying on the floor or ground, or collapsed or slumped in an unusual position. A person lying on a bed or sofa, or sitting on a chair, does not count."
- **`smoke-alarm`:** "A smoke or carbon-monoxide alarm sounding: a loud, repeating, high-pitched beep or chirp pattern (for example three beeps, a pause, then three beeps)."
- **`baby-crying`:** "A baby or young child crying, wailing or screaming."
- **`glass-breaking`:** "Glass shattering, or a sudden loud crash of something heavy falling or breaking."
- **`call-for-help`:** "A person calling for help: shouting 'help', screaming in distress, or calling out urgently as if hurt or in danger."

Both fire built-ins share one `detectGroup: "fire"`, so the router asks Nano one fire question per frame. `resolveFireRule(match, room, presence, now, windowSec)` in the engine picks which built-in an event belongs to. If one of the two is disabled, a fire in that situation creates no event.

## Engine API (`web/src/rules/`)

Pure modules (no Firestore) with unit tests:

- `model.ts`: all types above (`Rule`, `BuiltinRule`, `CustomRule`, `Action`, `Severity`, `EventDoc`, `Verdict`, `PresenceDoc`, `Source`, `Role`, `HouseholdSettings`), plus `validateCustomRule(input)` and `validateActions(actions)` returning error lists.
- `builtins.ts`: the 7 definitions and `BUILTIN_IDS`.
- `merge.ts`: `effectiveRules(overrides, customs): Rule[]` (code defaults + override docs + custom docs); `rulesForSource(rules, source)` (enabled, modality matches the source, `sources` includes it or is `"all"`).
- `presence.ts`: `PresenceTracker`:
  - `observe(room, sourceId, personPresent, at)`: a `true` sets `lastPersonSeenAt` for the room; a `false` changes nothing (another camera in the room may still see the person).
  - `isUnattended(room, at, windowSec)`: true when nobody has been seen in the room for `windowSec`, **or never seen since the tracker started and at least `windowSec` has passed since start** (so a fresh hub start doesn't instantly call a fire unattended; it waits the window, unless restored from `presence/` docs).
  - `restore(docs)` and `dirtyRooms(at)` (rooms whose state changed or whose last write is ≥ 15 s old) for the throttled save.
- `cooldown.ts`: `CooldownGate.allow(ruleId, sourceId, at)` per rule per source.
- `stillness.ts`: `StillnessTracker` for `person-fallen`. `observe(sourceId, match, at)`: a match starts (or continues) a run for that source; a non-match resets it. `isStill(sourceId, at, stillForSec)` is true once matches have run unbroken for `stillForSec`. Repeated `match: true` on heartbeat frames is what "not moving" means here (Nano can't compare frames). `stillForSec` is a built-in constant (30), not user-editable in P05. P08 calls it; P05 owns and tests it.

Firestore modules (thin, tested against the emulator):

- `rulesRepo.ts`: `listRules(db, hid)`, `watchRules(db, hid, cb)`, `setBuiltinOverride(db, hid, id, patch)`, `createCustomRule`, `updateCustomRule`, `deleteCustomRule` (refuses built-in ids client-side too).
- `eventsRepo.ts`: `createEvent`, `updateEventVerdict`, `ackEvent`, `watchEvents(db, hid, {limit})` ordered by `createdAt` desc.
- `presenceRepo.ts`: `savePresence(db, hid, docs)`, `loadPresence(db, hid)`.
- `sourcesRepo.ts`: minimal CRUD for source docs (P07 may extend).
- `household.ts` (existing, in `web/src/household`): role change to `"primary"`, `updateSettings`, `saveMemberProfile`.

Timestamps use `serverTimestamp()` on writes; the rules check `== request.time`.

## Firestore rules

Written inline with the `firebase:firestore-rules-creation` skill (the subagent can't start in this build). Structure:

- `household(hid)` = `get(/databases/$(database)/documents/households/$(hid)).data`
- `roleIn(hid)` = `household(hid).members[request.auth.uid]` guarded by `in`
- `isMemberOf(hid)`, `isPrimaryOf(hid)` (role `"primary"` or `"owner"`)
- Per-collection validators as listed above, with `keys().hasOnly`, type and length checks, immutable fields compared to `resource.data`.
- Default deny stays.

Emulator tests in `web/test/firestore.rules.test.ts` (extend) cover, for each collection: member read ok, non-member read denied, secondary write denied where the table says so, invalid shapes denied, built-in delete denied, unknown built-in id denied, event update outside the allowed keys denied, `ack` twice denied, client setting `escalatedAt` denied, legacy `"owner"` household treated as primary.

## Left to the builder

- File layout inside `web/src/rules/` beyond the modules named above.
- Exact validation limits not stated here (for example `note` length ≤ 500).
- Whether `watch*` functions return unsubscribe functions or hooks (prefer plain functions; P09 wraps them).
- Indexes: add `firestore.indexes.json` entries only if a query needs one.

## Calls made by the builder of this doc (owner can override)

- Legacy `"owner"` role is accepted and read as `primary`; no data migration. The create rule also accepts `{uid: "owner"}` for one release, so an old cached app tab can still create a household.
- Built-in overrides are partial and merged field by field.
- Event `status` and `cloud` are write-once after create (`pending` → final), enforced in the rules, so push (P10), escalation (P13) and the false-alarm count can trust them.
- The "still for 30 s" logic for a fallen person is a P05 pure module; P08 wires it in.
- Only primaries create events (the hub runs as a primary account).
- `glass-breaking` and `call-for-help` ship disabled by default.
- A fresh hub start waits one window before declaring a room unattended.
- Both fire rules require cloud confirmation; custom rules default `confirmInCloud: false`.
