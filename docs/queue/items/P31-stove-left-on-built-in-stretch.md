# P31 — Stove-left-on built-in (stretch)

Status lives in the index (`../README.md`), not here.

## Why

More breadth for the judges, and a common real hazard: a hob left on in an empty kitchen. This was split out of P16 on 2026-11-19, because it is a different kind of work from P16's audio rules.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.2 (the optional stove-left-on rule, "built-in custom-style") and §5.3 (on-device check)
- `docs/queue/items/P16-extra-built-in-rules-stretch.md`, Log 2026-11-19
- `web/src/rules/builtins.ts` (`FIRE_DETECT`, and the unattended condition as the pattern)

## Decided

- Owner, 2026-11-19: build it only if time remains before submission. Drop it on 2026-11-27 if it is not done.
- It is a visual rule with a presence and duration condition (stove on, nobody seen in the kitchen for N minutes), like unattended fire.

## Open question

How does Nano tell "stove on" (a flame, a glowing element, a steaming pan) from a stove that is off? An induction hob shows little. How is the on-device half tested, given that the cloud harness only scores the cloud check?

## Done when

- The rule's on-device and cloud checks are scored on labelled footage (owner-filmed or CC0), with results logged.
- It runs as a built-in in the hub and fires on a staged "stove on, kitchen empty" clip.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

### 2026-11-20: harness scoring (plan Task 5)

Spec `docs/superpowers/specs/2026-11-20-p31-stove-left-on-design.md`, plan `docs/superpowers/plans/2026-11-20-p31-stove-left-on.md`. Clips: CC0/PD only (`tools/harness/clips/LICENSES.md`); the owner's induction footage had not arrived.

**On-device (Nano), device prompt v2, every visual built-in, as in the hub.**

Draft 1 detect text, 2 repeats (14:34Z):

| rule | TP | FP | FN | TN | precision | recall | errors |
|---|---|---|---|---|---|---|---|
| unattended-fire | 12 | 4 | 2 | 10 | 75% | 86% | 0 |
| stove-left-on | 10 | 12 | 0 | 8 | 45% | 100% | 0 |
| presence (frames) | 2 | 3 | 0 | 123 | 40% | 100% | 0 |

Fire-on-stove+ 6 of 10. Empty-kitchen frames with a person: 0 of 54. Nano said yes at 0.90 to 0.98 to a visible cold stove (red-kettle, cooktop-off, gas-off clips).

Round 1, draft 2 ("say yes only if you can see …; just seeing a stove is not enough"), 1 repeat (14:44Z): stove 4/3/0/7, P 57%, R 100%, 1 error (pans-bubbling left unanswered). FPs: red kettle, warm under-cabinet lights over a cold range, a panning gas-off clip.

Round 2, draft 3 (adds "room lights, under-cabinet lights, reflections on metal, or a red or orange object are not a glow"), 2 repeats (14:49Z), **final device numbers**:

| rule | TP | FP | FN | TN | precision | recall | errors | p50 / p95 |
|---|---|---|---|---|---|---|---|---|
| unattended-fire | 12 | 4 | 2 | 10 | 75% | 86% | 0 | 5.1 s |
| stove-left-on | 9 | 7 | 0 | 13 | 56% | 100% | 1 | 4.2 s / 7.7 s |
| presence (frames) | 2 | 5 | 0 | 121 | | | | |

Fire-on-stove+ 4 of 10 (gas flame, glowing ring). Empty-kitchen frames with a person: 1 of 54 (1.9%), under the 2% bar, so `unattendedForSec` stays 600. Remaining stove FPs: lit under-cabinet lights over a cold range (2/2), a panning gas-off clip (2/2), single frames of three others.

**Cloud**, gemini-3.5-flash-lite, cloud prompt v2, `stove-left-on` only, draft 3, 2 repeats (15:00Z), 30 calls, $0.0248 (P06 total $0.3747 of $1.50):

| rule | TP | FP | FN | TN | precision | recall | errors | p50 / p95 |
|---|---|---|---|---|---|---|---|---|
| stove-left-on | 10 | 0 | 0 | 20 | 100% | 100% | 0 | 1.8 s / 2.6 s |

No v5 cloud prompt was needed.

**Decision:** the on-device half missed the 0.8 precision bar after the two allowed rounds, so the rule ships `enabled: false` with the draft 3 text (commit 15466cc), like glass-breaking. Because every device match is confirmed in the cloud (100% precision here), enabling it would cost cloud calls on cold stoves, not false alerts. The owner decides whether to turn it on.

### 2026-11-21: live hub check, final review, done

**Live check (plan Task 6),** dev server against the local emulators, guest household `3aCRIf5YlRdDDndQlxfECRhImOvD`. The rule ships disabled, so for this check only, a `rules/stove-left-on` override `{kind: builtin, enabled: true}` was written in the emulator. Nothing in the repo was changed; the shipped value stays `enabled: false`.

- **Positive:** source "Kitchen cam" in room "Kitchen", playing the staged loop (`tools/harness/clips/visual/stove-pot-steaming.mp4`) from 10:21:49.
  - Nano intermittently answered the fire question "yes" on the bubbling pan. The stove yielded on each of those frames (last at 10:30:26), and an "Unattended fire" event `mZpfg8LbS3YOFDj8Iw3b` was raised at 10:25:21. The cloud dismissed it (0.01, "emitting steam rather than smoke or fire").
  - **"Stove left on" fired at 10:31:27**, 61 s after the last fire match: event `FoChsBihxujknQXCIYN8`, local text "Stove left on in the Kitchen, and no one has been seen there for 10 minutes."
  - The cloud **confirmed** it (1.0, "Pans show bubbling liquid and steam."); its alert line reads "In the Kitchen, a cooking hob is visibly switched on with bubbling liquid and steam, and no one is in the room." Later frames: `cooldown`.
  - The shared emulators went down from 10:24 to 10:33. The hub kept deciding locally, the event writes queued offline, and the cloud confirmation ran once Firestore was back (events written 08:34:05Z).
- **Negative:** a second source "Kitchen door cam" in "Kitchen", looping the person still `child-kneeling.jpg`, added at 10:35:06. Its 10:35:36 check saw the person. The next stove match on Kitchen cam (10:35:51) was skipped as `attended`, and no new stove event was raised.
- Screenshots (local, git-ignored): `.superpowers/sdd/2026-11-20-p31-stove-left-on/live-positive.jpg`, `live-negative.jpg`.

**Final whole-branch review (opus):** no critical issues. Two important findings were fixed in 88f05f2:
- `firestore.rules` `builtinIds()` lacked `stove-left-on`, so the owner could not turn the rule on with an override. The rule is added and has a rules test.
- The `presenceNeeded` router test could not fail. It is rewritten as a two-camera positive case plus a negative case.

The same commit also added an exact-60 s yield test, an explicit device threshold column, and the `fire-on-stove+` row needing positives only. The `yieldsTo` comment now describes the behaviour.

Minors left open:
- `attended` and `yielded` records are written on every checked frame while someone cooks (about 180 per hour in the 200-entry ring).
- The yield is per camera, so the same hob seen by two cameras can raise fire on one and stove on the other.

**Verified (2026-11-21):** `npm --prefix web test` 943/943, `npm --prefix web run test:harness` 43/43, `(cd web && npx tsc --noEmit)` clean, `npm --prefix web run test:rules` 150/150.

Session: resumed in `f86fba04-dd2e-49b5-acbd-585630056637` (the first session, `2905dea6-354a-4557-b63c-72aa701acb8d`, hit its usage limit during the live check).
