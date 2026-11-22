# P57 — Audio cloud check respects cooldown (short design)

Approved by the owner 2026-11-22. Queue item: `docs/queue/items/P57-audio-cloud-check-respects-cooldown.md`.

## Intent

P50 measured that looping demo audio is the main cloud cost: each audio trigger (about 6 a minute per looping mic) sends a `classifyAudio` call, even while the matching rule's cooldown will drop the result at `write()`. Stop paying for cloud calls whose answer cannot produce an event.

## Goals / non-goals

- Goal: a trigger whose audio rules are all cooling down for that source makes no cloud call and spends no daily-cap slot.
- Goal: rules that are not cooling down are still asked (and only they are), so a real event is never missed because another rule is cooling.
- Goal: the P47 smoke-alarm beep-pattern hold behaves as before.
- Non-goal: the P26 escalation clip recorder still starts on each trigger (local only, no cloud cost).
- Anti-goal: skipping the cloud for a mic whenever *any* rule is cooling (would miss e.g. a baby crying during the smoke alarm's 300 s cooldown).

## Approaches

1. **Per-rule pre-filter (chosen).** Before the cap check, drop rules that are cooling for this source; ask the cloud about the rest; skip the call when none are left.
2. Skip the whole call when any rule cools. Rejected: misses real events (anti-goal).
3. Record the cooldown at trigger time. Rejected: a dismissed or undecided reply would then start a cooldown with no event.

## Design

1. `CooldownGate.cooling(rule, sourceId, atMs): boolean` — a peek that records nothing. `allow` is unchanged and still records on write.
2. `AudioCoordinator.handle`: after picking the mic's audio rules and creating the entry, filter out rules where `cooldown.cooling(rule, source.id, e.at)`. If none remain, log one decision `{ kind: "audio", where: "cloud", outcome: "cooldown", ruleIds: <cooling ids>, reason: "cooling down", framesSent: 0 }` and return before `tryCall` (no cap slot spent). The entry is kept so follow-up triggers with the same key (a later alarm pattern) make no call.
3. Smoke-alarm hold: unchanged. It runs only after the cloud confirms smoke-alarm; a cooling smoke-alarm is not asked, and its confirmation would have been dropped by `write()` anyway.
4. Race (builder's call, accepted): two triggers in flight can both pass the peek; the second is still dropped by `allow` in `write()`. At most one extra call per cooldown expiry.

## Tests (Done when)

- `audio.test.ts`: looping triggers while the only rule is cooling → zero `classify` calls, `tryCall` not called, a `cooldown` decision logged.
- Mixed: two audio rules, one cooling → `classify` called with only the non-cooling rule.
- Smoke-alarm pattern hold still writes after a pattern arrives (once out of cooldown) and still rejects with no pattern; works while another rule is cooling.
- `router.test.ts`: an end-to-end loop on one mic makes one cloud call, then none during the cooldown.
- Hub check: `hearthguardCost.summary()` shows audio calls stop while the rule is cooling.

## Chain instructions

- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P57` first.
- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of `superpowers:writing-plans`.
