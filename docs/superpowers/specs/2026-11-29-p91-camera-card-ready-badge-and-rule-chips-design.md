# P91 — Camera card: ready badge and rule chips (design)

Item: `docs/queue/items/P91-camera-card-ready-badge-and-rule-chips.md`. Status: draft, waiting for owner approval.

## Working instructions for the chain

- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- When the chain reaches `superpowers:finishing-a-development-branch`, run `/pick done P91` first.
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <this spec path>` in place of `superpowers:writing-plans`.
- UI work goes through the Impeccable skill (`impeccable:impeccable`), using its critique command first.

## Intent

The owner wants a hub camera card to show at a glance **what it watches for** and **which of those things went off**. Today the card shows one verdict line ("✓ Nothing to report", "⚠ Unattended fire") and a where-badge ("on-device", "cloud ✓"). Nothing on it lists the rules that apply to the camera. A judge watching the demo can't see that the kitchen camera is armed for "Cat on counter" until the cat shows up.

## Goals

1. **A badge row on every hub camera card.**
   - On the left, a status badge.
   - Then one chip per rule that applies to the camera. Each chip shows a 2-3 word label with a small "rule" caption beneath it.
2. **The status badge states (owner-decided):**
   - `ready`: green "Ready". The camera is live, its checks are running, and no alert is showing.
   - `checking`: amber "Checking…". An alert is waiting for cloud confirmation (a pending event). It uses a gentle opacity pulse, not a spinner, and the pulse stops under `prefers-reduced-motion`.
   - `alert`: the alert type (the matched rule's short label, e.g. "Unattended fire") in its severity colour: info, warning or critical, using the existing severity tokens.
   - `off`: gray "Not watching" with a short reason. The reasons: "Offline", "Connecting", "Checks stopped", "Checks paused", "Cloud paused", "Cloud limit" and "No rules" (see the precedence below). Owner decision: Ready must mean really armed.
3. **The chip states:**
   - `idle`: neutral. This is the default while the badge is `ready` or `off`.
   - `checking`: amber outline on the rule(s) the pending check is about.
   - `matched`: highlighted in the severity colour of its rule.
   - `grayed`: dimmed (other chips while one or more chips are matched).

   While the badge is `off`, every chip is `idle` with reduced emphasis (they show what *would* be watched).
4. **Short labels are stored data (owner decision: "Stored short label").**
   - Custom rules gain an optional `label` field, a string of at most 24 characters.
   - Built-in rules get hand-written labels in code (see the table below).
   - Rules with no label fall back to their `name`, cut to 24 characters with "…". The full name is always available as the chip's `title` and accessible name.
5. **The Impeccable critique of the card is recorded and its fixes applied.**
   - Run `impeccable:impeccable` critique on the current card (hub, demo selection, critical alarm state).
   - Save the critique to `docs/design/p91-camera-card-critique.md`.
   - Apply its material recommendations together with the badge row in one redesign. List any recommendation not applied in the critique file with the reason.

## Non-goals

- No change to how checks run, the router, cooldowns, caps, or what `tileVerdict` decides. The decisions table and the alarm band keep their current logic.
- No change to the phone node screens or the alerts view (they don't show camera cards).
- No new rule types or actions.

## Anti-goals (failure even if it technically works)

- A green "Ready" on a camera that is not actually checking anything.
- A chip highlighted for a rule that did not match (e.g. highlighting every rule a check *asked about* rather than the one it *decided*).
- The badge row pushing the critical alarm's "Seen it / False alarm" answers out of view, or competing with the red alarm band for attention.
- Colour as the only signal. Every state must also differ in text (badge) or in shape/weight and accessible name (chips).

## Constraints

- English UI. Contrast pairs must pass `docs/design/contrast-pairs.json` checks (add the new pairs there).
- Design language comes from `PRODUCT.md`, `docs/design/brief.md` and the existing `hub.css` tokens. Severity colours already exist (`alert-*`, `sev-mark-*`, `tone-*`).
- Firestore rules change → deploy `firestore:rules` to `hearthguard-2026` **from master only** (memory: deploy hosting from master only), and not at the same moment as P95's deploy (it also uses `hosted:firebase`). Hosting is redeployed from master after merge for the Chrome check.
- `web/` tests (`npm test` in `web/`) and typecheck must pass. Firestore rules tests (emulator) must pass with the new optional field.

## Approaches

- **A. A separate badge model beside the verdict (chosen by the owner).** A new pure function computes the badge and chip states from the same inputs `tileVerdict` uses. A new `RuleBadges` component renders them in `SourceTile`. Clean table-driven tests, and the verdict logic tuned in P58, P63 and P80 stays untouched.
- B. Extend `TileVerdict` with state and chips. Fewer files, but it tangles chip state into dense verdict edge cases that the decisions table also depends on. Rejected.
- Labels: a display-only shortener and renaming the demo rules were considered. The owner chose a stored label.

## Design

### Short labels

- `web/src/rules/model.ts`:
  - `RuleBase` gains `label?: string`.
  - `MAX_LABEL = 24`.
  - `validateCustomRule` accepts it: it is optional; when present it is trimmed, 1-24 characters and non-blank.
  - Add a helper `ruleLabel(rule): string` that returns `label` if set, else `name` cut to 24 characters with "…".
- `web/src/rules/builtins.ts`: each built-in gets a `label`:

  | id | label |
  |---|---|
  | unattended-fire | Unattended fire |
  | fire-attended | Fire, people present |
  | person-fallen | Person fallen |
  | stove-left-on | Stove left on |
  | smoke-alarm | Smoke alarm |
  | baby-crying | Baby crying |
  | glass-breaking | Glass breaking |
  | call-for-help | Call for help |

  Built-in labels are not overridable (override docs keep their field list).
- `firestore.rules` `isValidCustomRule`: `label` becomes an optional key (`hasAll` stays on the required list; `hasOnly` adds `label`), validated with `isLabel(d.label, 24)` when present. Add an emulator rules test for: with a label, without one, and too long.
- `web/src/rules/rulesRepo.ts`: add `label` to `CUSTOM_FIELDS`, and read and write it. Omit the key when it's empty, so old docs and old clients stay valid.
- **Rule writer** (`web/src/inference/text/rulePrompt.ts`, `ui/hub/rules/writeRule.ts`): the JSON schema and prompt gain `label`: "2 or 3 words naming what is watched for, e.g. 'Cat on counter', 'Smoke alarm'". Clamp it to 24 characters when mapping it to the draft. If the model omits it or returns blank, derive the label from `nameFromDetect`, cut to 24 characters.
- **Rule editor** (`ui/hub/rules/CustomEditor.tsx`): a "Short label" field under the name. It follows the drafted label until the user edits it (same "touched" pattern as the name), with a 24-character limit and a hint "Shown on camera cards".
- **Demo rules** (`web/src/demo/catalog.ts` `DEMO_RULE_GROUPS`): add labels: Cat on counter, Lab boil-over, Person collapsed, Hillside smoke, Creek flooding, Dangerous waves, Chainsaw. `web/src/demo/seed.ts` only updates `sources` on demo rules that already exist. Extend its update branch to also write `label`, so guest households seeded before P91 get the labels on their next seed. (P84, parked, also touches `web/src/demo`. Keep these edits small.)

### Which rules apply to a camera

A pure helper `rulesForSource(source, rules)` in `web/src/ui/hub/badges.ts` returns, for each rule:
- the rule must be enabled;
- its `sources` must be `"all"` or include `source.id`;
- a `visual` rule needs `video` in `source.modalities`, and an `audio` rule needs `audio` there.

Order: matched first (when in alert), then by severity (critical → info), then built-ins before custom rules, then by label.

### The badge model

`cardBadges(input): CardBadges` in `web/src/ui/hub/badges.ts`:

```ts
type BadgeState =
  | { kind: "ready" }
  | { kind: "checking" }
  | { kind: "alert"; severity: Severity; label: string }
  | { kind: "off"; reason: "Offline" | "Connecting" | "Checks stopped" | "Checks paused" | "Cloud paused" | "Cloud limit" | "No rules" };
type ChipState = "idle" | "checking" | "matched" | "grayed";
type CardBadges = { badge: BadgeState; chips: { ruleId: string; label: string; name: string; severity: Severity; state: ChipState }[] };
```

Inputs:
- the `HubSourceView`: `status` (`idle | starting | live | needs-input | error | ended`) and `error`;
- the applicable rules;
- the newest decisions for this source (same filtering as `tileVerdict`; `null` when the router is not connected);
- the events for this source;
- the hub state: `videoPaused` (HubScreen's existing `paused`: Nano unavailable and not in cloud-vision), `connected` (`snap.connected`), and `cloudStop: "limit" | "paused" | null` (the same signal `CloudStopBanner` uses).

The order of precedence:

1. **Not live**: `off`. `needs-input`, `error` and `ended` give "Offline". `idle` and `starting` give "Connecting".
2. **No applicable rules**: `off` "No rules". **`view.error`** (pipeline failed while the source is fine) → `off` "Checks stopped". **Router not connected** (`connected` false) → `off` "Checks stopped".
3. **A pending event** for this source (`status: "pending"`: the cloud is still confirming) → `checking`, and that event's rule chip is `checking`. This comes *before* open alerts, because `isOpenAlert` is also true for pending events. There is no hub signal for an on-device check that is still under way (decisions are written only once decided), so `checking` means cloud confirmation only. (Builder-check finding, my call.)
4. **An open (non-pending) critical or warning alert event** (`isOpenAlert`, unacked, not dismissed) → `alert` with the event's severity and the label of `ruleLabel(rules.get(e.ruleId))` (fall back to `e.ruleName`). That rule's chip is `matched`, and the others are `grayed`. This mirrors `tileVerdict`'s "an open critical keeps the tile red". Warnings also stay until answered.
5. **Can the camera check any of its rules right now?** (My call: Ready means really armed, so the camera is off only when *none* of its rules can be checked.)
   - Visual rules can be checked unless `videoPaused`.
   - Audio rules can be checked unless `cloudStop` is set (audio always goes to the cloud).
   - If no applicable rule can be checked → `off`: "Cloud limit" or "Cloud paused" when `cloudStop` is the cause, else "Checks paused".
   - A video camera whose on-device checks still run while the cloud is paused stays `ready`. The existing card and banner text already explain the cloud stop.
6. **The newest verdict decision** (same selection as `tileVerdict`: skip snapshots, held and cooling decisions, failed checks):
   - `match` or `confirmed` with a non-empty `decidedRuleIds` (fall back to `ruleIds[0]` when `decidedRuleIds` is absent) → `alert` with the highest severity among the matched rules. The label is that rule's label. Matched chips are `matched` and the rest `grayed`.
   - The alert lasts exactly as long as `tileVerdict` keeps showing it, i.e. until a newer verdict decision replaces it. The badge and the verdict line never disagree. (My call, replacing a cooldown timer.)
   - Anything else (no-match, dismissed, rejected, a stopped check) → `ready`.
7. No decisions yet, live, rules checkable → `ready`.

"Checks stopped", "Cloud paused" and "Cloud limit" keep the existing card text that explains them. The badge only names them.

### Rendering

- `web/src/ui/hub/RuleBadges.tsx`: a row under the title row in `.tile-info`. The status badge is first; chips follow, each a two-line pill (label on top, a small uppercase "rule" caption under it).
- Overflow: chips wrap. Past two rows (measured with `ResizeObserver`; tests use a `maxVisible` prop) the rest collapse into a "+N more" button that expands the row in place. Matched and checking chips are never collapsed.
- Accessibility:
  - The row is `role="list"` with `aria-label="Rules on this camera"`. Each chip is a `listitem` with an accessible name like "Rule: Cat on counter, matched".
  - The status badge is a `role="status"` live region (polite), except on critical, where the existing alarm band is already `role="alert"`, so the badge must not double-announce.
- Severity colours come from the existing tokens. Gray uses the muted token. New colour pairs are added to `contrast-pairs.json`.
- While critical, the existing red band and the "Seen it / False alarm" answers stay where they are. The badge row sits below the answers.
- `HubScreen.tsx` computes `cardBadges` per tile (next to the existing `tileVerdict` call, with `paused`, `snap.connected` and the cloud-stop signal) and passes it to `SourceTile` as a `badges` prop. Demo cards use the same path.
- The existing "Paused" verdict text (`pausedVerdict`) stays. The badge's "Checks paused" agrees with it.

### Impeccable

1. Before coding the row, run the Impeccable critique on the current card in the running app: idle, demo, alarm and phone-waiting states. Write `docs/design/p91-camera-card-critique.md` with findings ranked by severity.
2. Design the new card (badge row plus critique fixes) with Impeccable. Implement it.
3. Do a short Impeccable polish or audit pass on the result. Record the outcome in the same file.

### Tests

- `badges.test.ts`, table-driven over `cardBadges`:
  - ready (live, rules, no-match);
  - checking (pending event; chip outline only on that rule);
  - matched (one matched rule → matched, others grayed; two matched → both matched; the alert's severity is the highest);
  - grayed;
  - off for each reason, including a video camera with `videoPaused`, an audio-only camera with `cloudStop`, and a video camera that stays ready under `cloudStop`;
  - a pending warning event → checking, not alert;
  - an open critical alert overriding a later no-match;
  - the alert lasting until a newer verdict decision;
  - a rule asked about but not decided stays grayed (anti-goal guard).
- `rulesForSource` tests: sources `all` or a list, modality filtering, disabled rules, ordering.
- `RuleBadges.test.tsx`: renders the labels and captions, the accessible names, the "+N more" collapse that keeps matched chips visible, and no `role="status"` on critical.
- Model, rule writer, editor and rules repo tests for `label`. Firestore rules emulator test for `label`.
- `web/` `npm test` and typecheck pass.

### Verification

Check in Chrome (Claude-in-Chrome, Browser 1) on the hosted app (`hearthguard-2026`), after the master deploy:
- a signed-in hub card shows Ready and its chips;
- "Try the demo": the kitchen cat flips the badge to "Cat on counter", highlights that chip and grays the rest;
- the fire card shows "Unattended fire" in critical red with the band and the answers intact;
- a disconnected or connecting camera shows "Not watching".

Take screenshots for the item log.

## Left to the builder

- Exact spacing, pill shape and caption type size: within Impeccable's direction and the existing tokens.
- Whether the "+N more" expansion animates (respect reduced motion).
- Internal file split under `web/src/ui/hub/`, as long as `cardBadges` stays pure and tested.
