# P77 — Audio heartbeat for custom audio rules (design)

Item: `docs/queue/items/P77-custom-audio-rules-reach-the-cloud-on-ste.md`. Approved by the owner 2026-11-24.

- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P77` first.
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of `superpowers:writing-plans`.

## Why

P70 (live footage): the audio trigger (RMS spike, sustained loud sound; `web/src/triggers/audioLevel.ts`) fired on 13 of 69 real birdsong clips, so the app's birdsong recall was 20 % while the cloud alone reached 93 %. Loudness cannot separate steady ambient sound: on the committed liveclips birdsong clips, positives and negatives both span −5 to −50 dBFS. Live, the adaptive floor (`floorUpTauSec` 30) rises to a steady sound within about 30 s, so it never fires. Custom audio rules for steady ambient sounds (birdsong, frogs, a stream) cannot work through a level trigger.

## Goals

- Custom audio rules on a mic reach the cloud regularly even when no level trigger fires.
- Built-in audio rules: no new cloud calls, no new false alarms.
- Cloud cost stays bounded and can never starve the camera checks (the fire story).

## Non-goals

- A per-rule interval setting or any new UI beyond the decision log.
- Changing level/beep triggers or their thresholds.
- A new cloud re-score on the quota (waits for Sprint 3, P44).

## Approaches

1. **Audio heartbeat (chosen by the owner).** Periodic cloud check per mic with custom audio rules. Predictable cost, catches any steady sound; up to one interval of delay.
2. Chirp-density trigger (count short onsets): cheaper when quiet, but tuning risk and false triggers on speech, TV and forest noise (P69).
3. Soundscape-change trigger (floor rises and holds): cheapest, misses sound present at start.

## Design

- **Interval:** `audioHeartbeatSec: 600` in `web/src/triggers/defaults.ts`.
- **Who:** a mic (source with audio) that has at least one active custom audio rule (`rulesForSource`, `modality === "audio"`, not a built-in id). Mics with only built-in audio rules get no heartbeat.
- **What is asked:** only the custom audio rules of that mic, minus rules cooling down (P57). Built-in rules are never in a heartbeat call.
- **Clip:** 5 s (`clipBeforeMs + clipAfterMs`), the most active 5 s of the PCM ring (12 s), by RMS, so a chirp is more likely inside. Same WAV encoding and `classifyAudio` call as a level event.
- **Yields to level events:** if a level event on that mic made a cloud call in the last interval, the heartbeat waits (the timer counts from the last cloud audio call for the mic).
- **Budget:** goes through `tryCall` like any call (daily cap, kill switch, pause). In addition the heartbeat is skipped once the day's used cloud calls reach half of `dailyCalls` (250 of 500 by default), logged as skipped with reason "heartbeat budget".
- **Log:** decisions carry `reason: "heartbeat"` (or a trigger field the decision log already supports) so the dashboard and stats show them as heartbeat checks. Matches write events exactly like level-triggered audio matches (cooldown, actions).
- **Where (builder's call within this shape):** the timer and ring selection likely belong in `web/src/triggers` (engine/pipeline emits an `audio-heartbeat` event or a `reason: "heartbeat"` audio event with `clip()`), and the custom-only filtering and budget check in `web/src/inference/router/audio.ts` (`AudioCoordinator`).
- **Harness:** `tools/harness/src/audioWindow.ts`/`metrics.ts`: for a clip where the level trigger does not fire, custom audio rules count as asked by the heartbeat (the window is the clip's most active 5 s, as the cloud-only column already uses its loudest second); built-in rules keep `triggered: false`. The P70 saved run can be rescored offline with this gate (`tools/livecap/livecap/score.py` reads `gate`; add a heartbeat rule that treats custom audio rules as asked).

## Done when

- Unit tests: a mic with a custom audio rule makes a heartbeat call after the interval with no level event; a level-event call resets it; a mic with only built-in audio rules makes none; heartbeat calls hold no built-in rules; the half-cap budget skips it; cooldown rules are left out.
- Offline rescore of `docs/evidence/runs/2026-11-23-p70-final-quota.json` with the heartbeat gate: birdsong's app recall equals its cloud recall (about 93 %); built-in rows unchanged. Logged in P77's Log.
- `npm --prefix web test` and `npm --prefix web run test:harness` pass; livecap tests pass.

## Left to the builder

- Exact event shape between triggers and router, and how the decision log marks heartbeat checks.
- Whether the half-cap check reads the cap module's counter directly or through a new dep on `AudioDeps`.
