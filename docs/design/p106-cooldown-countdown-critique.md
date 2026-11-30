# P106 — Impeccable critique of the cooldown countdown

Date: 2026-11-30. Target: `web/src/ui/hub/RuleBadges.tsx`, `.chip-countdown` in `web/src/ui/hub/hub.css`, at P106 `3728568`, before polish.

**Method:** dual-agent. Assessment A reviewed the source and the live local demo (Vite + emulators, Try the demo, cloud checks on) at 1440x900 and 390x844. Assessment B ran the detector on the source and injected it into the live hub at both sizes.

Mode: Operate. Screenshots: `docs/design/p106/before/`. One file, `a-1440-hub-critical-warning-matched.png`, was captured at about 447 px wide, with B's overlay showing.

## Design health score: 17/28 (61%, Acceptable)

Three heuristics are n/a.

| # | Heuristic | Score | Key issue |
|---|---|---|---|
| 1 | Visibility of system status | 2 | It was seen counting up (1 min 58 s → 2 min 3 s) and starting at 2 min 2 s on a 120 s rule; "again in 1 s" stays up for 5 s. |
| 2 | Match system / real world | 2 | "again in…" next to an active fire reads like a scheduled repeat alarm. |
| 3 | User control and freedom | n/a | Read-only label. |
| 4 | Consistency and standards | 2 | Cooling looks like idle; the screen reader hears different words and numbers than the screen shows. |
| 5 | Error prevention | 3 | It removes the "second cat made no alert, it's broken" confusion. |
| 6 | Recognition rather than recall | 3 | It sits under its rule, but nothing says why there is a wait. |
| 7 | Flexibility and efficiency | n/a | Passive display. |
| 8 | Aesthetic and minimalist design | 3 | It replaces a caption, but the chip width jitters as the text shrinks. |
| 9 | Error recovery | n/a | No errors involved. |
| 10 | Help and documentation | 2 | No hint about what a cooldown is or where to change it. |

## Detector (Assessment B)

- **Source scan** (`RuleBadges.tsx`, `SourceTile.tsx`): 0 findings.
- **Live hub, 1440 and 390:** findings were only `cream-palette` (the intended palette), `line-length` and one `low-contrast` (3.3:1, "and 2 more"). None of them are in the chips.
- **Countdown measurements:** 12 px text in `rgb(107,88,69)` on `rgb(255,250,240)`, 6.5:1 contrast; no truncation at 390 px.

## Priority issues

1. **[P1] The countdown can rise and can start above the cooldown.** The server timestamp's estimate is replaced, or the clocks are skewed. Fix: clamp to `cooldownSec`, and round the display to the 5 s tick.
2. **[P1] The wording is ambiguous on live alerts.** "again in…" can read as a repeat alarm. Fix: name the quiet period ("quiet for 1 min 40 s"), with one phrase for the screen and for screen readers.
3. **[P2] Second-level precision on a 5 s tick, and a stale end.** Fix: round to 5 s; end on "a few s".
4. **[P2] Cooling looks like idle, and the countdown shows on not-watching cards.** Fix: a quiet, distinct cooling border; hide the countdown when the badge is off.
5. **[P3] Screen readers hear "matched" and "cooling" and a different number.** Fix: one phrase for the screen and for screen readers.

## Persona red flags

- **Anxious caregiver:** after "Seen it", the card still says "again in 1 min 22 s", which reads as "it will alarm again".
- **Judge:** the seconds count is the only moving text on the card; a count-up looks like a bug.
- **Screen-reader user:** hears jargon, and a number that does not match the screen.

## Minor observations

- The `key` in `RuleBadges` leaves out the countdown, so the 2-row "+N more" measurement does not re-run when chips widen.
- On a critical card the rule name appears three times: badge, chip and verdict. This dates from P91.
- Warning and info alerts have no answer on the card, so their cooling state is rare. This predates P106.
- After "Seen it", the where-badge changed from "Checked in the cloud" to "On this laptop". This predates P106; check it separately.

## Owner's answers (2026-11-30)

- **Wording:** "can re-alert in 1:40" (mm:ss).
- **When it shows:** while the alert is open and after an answer.
- **Fixes:** all five.
- New request: buttons to turn a rule "off for X time". This is queued as its own item, because it needs a stored snooze, router support and a Firestore rules deploy.

## Polish applied

1. **P1 count-up:** `cooldownLeft` is capped at the rule's `cooldownSec`, so a server clock ahead of the laptop cannot start the count above the cooldown or make it rise.
2. **P1 wording:** the chip reads "can re-alert in 1:40" (`clockDuration`, `web/src/rules/duration.ts`).
3. **P2 precision:** the value is rounded up to the hub's 5 s tick, so it steps 1:40 → 1:35 and ends on 0:05, never sitting at "1 s".
4. **P2 cooling look:** `.chip-cooling` has a dotted border in `--muted`, distinct from idle (solid) and checking (dashed). A card whose badge says "Not watching" shows no countdown.
5. **P3 spoken words:** the label is "Rule: Cat on counter, can re-alert in 1 minute 40 seconds", the same value as the screen. There is no state jargon on chips with a countdown and no live region.
6. **Minor:** the chip-row measurement key includes the countdown's digit count, so "+N more" re-measures when a chip widens.

Verified live at 390x844: the critical matched chip is 138 px wide with no overflow (the page is 375 px wide). The cooling look was checked by setting its class in the live page, because the demo's looping clips keep re-matching, so "cooling" rarely shows there. Screenshots: `docs/design/p106/after/`.
