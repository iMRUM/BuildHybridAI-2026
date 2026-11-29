# P91 — Impeccable critique of the hub camera card

Date: 2026-11-29. Target: `web/src/ui/hub/SourceTile.tsx`, `web/src/ui/hub/hub.css`, as of master `5dd405b`, before P91.

**Method:** dual-agent. A ran a design review on the live hosted demo at 1440x900 and 1280x800 plus the source. B ran the detector on the source and on the hosted URL.

Mode: Operate (hub dashboard; judges arrive through "Try the demo").

## Design health score: 25/40 (Acceptable)

| # | Heuristic | Score | Key issue |
|---|---|---|---|
| 1 | Visibility of system status | 2 | "Paused", "No checks yet", "Watching…" and "Nothing to report" all differ, yet nothing says the camera is armed. An info match looks the same as all-clear. |
| 2 | Match system / real world | 3 | Plain words, but the badge says "Checked in the cloud" where brief §6 says "Cloud confirmed". |
| 3 | User control and freedom | 3 | Seen it / False alarm / Stop siren, and Remove is confirmed inline. |
| 4 | Consistency and standards | 2 | The title row lays out three different ways depending on card width. |
| 5 | Error prevention | 3 | |
| 6 | Recognition rather than recall | 2 | The card doesn't show which rules it watches, so you cross-check the Rules column. |
| 7 | Flexibility and efficiency | 2 | No keyboard path to answer an alarm. |
| 8 | Aesthetic and minimalist design | 3 | Calm, but two equal bordered icon buttons on every card. |
| 9 | Error recovery | 3 | "Checks stopped: {error}" with Retry, though the raw error can be technical. |
| 10 | Help and documentation | 2 | Tooltips only. |

## Design specificity

**LLM assessment:** the card belongs to Hearthguard:
- walnut card, Literata room name;
- teal/blue where-badges;
- one red ring plus a solid band for an alarm.

The weakness is structural: the card has no fixed anatomy.

**Deterministic scan:**
- No findings in `web/src/ui/hub` (67 files), in `SourceTile.tsx`, `StatusStrip.tsx` and `HubScreen.tsx`, or in `hub.css`.
- The hosted URL scan reached only the signed-out sign-in page. It found one low-contrast warning on `.signin-pitch` (4.0:1 at 1440, 4.4:1 at 1280). That is unrelated to the card; it is listed under Minor.
- The detector does not judge layout, so "no findings" is not "clean".

## What's working

- **The critical band.** It is solid red across the video, uses `role="alert"`, and the answers sit on the card.
- **Red is kept for danger.** A warning uses the `--warn` ring, a mark and bold text, so it is never colour alone.
- **The where-badge** shows the hybrid path on every card.

## Priority issues

1. **[P1] The title row reflows into different layouts.**
   - **Why:** flex-wrap plus the 420 px container query stack room, badge, controls and verdict in a different order on each card width. A badge row on top of that gets worse.
   - **Fix:** a fixed three-row anatomy:
     - identity: icon, room, name, spacer, extra, ⋯. It never wraps; the name ellipsizes first.
     - the badge row.
     - the verdict line: verdict text, `--muted` time, where-badge at the end.
   - *(layout)*
2. **[P1] The alarm card is off-screen or clipped.**
   - **Why:** at 1280x800 the fire card is fully below the fold. At 1440x900 "Stop siren" is cut off and the card is taller than its row-mates.
   - **Fix:** put alarming tiles first in the grid. Keep the answers on one row that wraps cleanly.
   - *(adapt)*
3. **[P1] An info match looks the same as all-clear.**
   - **Why:** "Cat on the kitchen counter · 7 s ago" renders in plain `--fg` with no mark, and nothing says what the card is watching for.
   - **Fix:** the P91 status badge (alert state for every severity, info included) plus matched/grayed chips.
   - *(clarify)*
4. **[P2] The band repeats and breaks badly.**
   - **Why:** it wraps as "Unattended fire · / Checked in the cloud · just now", leaving a dot hanging at the line end. It repeats the where-badge shown below it, and on a narrow card it covers about a third of the video.
   - **Fix:** the band shows the rule and the time only. Draw the separator with `.band-part + .band-part::before` so it wraps with the part after it.
   - *(distill)*
5. **[P2] Control clutter.**
   - **Why:** Shuffle and ⋯ are two equal 44 px bordered squares on every card.
   - **Fix:** Shuffle becomes borderless.
   - *(quieter)*

## Persona red flags

- **Alex (power user):** no keyboard path to answer the alarm; the answers are not focused when it arrives.
- **Sam (accessibility):**
  - If grayed chips are done with opacity, `--muted` text falls below 4.5:1. Use the `--muted` colour, not opacity.
  - The badge's live region must stay silent on critical, because the band already announces it.
- **Riley (stress tester):** with 6+ rules the chip row could double the card's height. Cap it at two lines plus "+N more".
- **Judge with only Chrome:**
  - Opens on four "Paused" cards.
  - At 1280x800 the fire card is off-screen.
  - The cat result reads as if nothing happened.

## Minor observations

- The name ("Kitchen camera") repeats the room. Show it only when it adds something.
- "Edit rules" wraps to two lines at 1280.
- The disabled Shuffle doesn't say why it's disabled.
- `.signin-pitch` contrast is 4.0:1 at 1440 (sign-in page, outside P91).

## Badge row direction (applied in P91)

**Placement:** its own row under the identity row, 8 px gap, at most two lines plus "+N more". On critical it sits below the answers, and the status badge is drawn as an outline so it doesn't compete with the band.

**Status badge:** pill, 28 px tall, 0.875rem / 700, with a leading dot as the non-colour cue.

| State | Look |
|---|---|
| Ready | `--ok` on an `--ok` tint |
| Checking | `--warn` on a `--warn` tint |
| Alert, warning | `--warn` on a `--warn` tint |
| Alert, critical | outline in `--crit` |
| Alert, info | `--fg` on `--soft` with an accent border |
| Off | "Not watching · Offline" in `--muted` on `--soft`, regular weight |

**Chips:** small-radius rectangles, distinct from the pill badges.
- 1 px `--line` border, transparent fill.
- Label 0.875rem / 600 `--fg`; caption "rule" 0.75rem `--muted`.

| State | Look |
|---|---|
| Matched | 2 px severity border plus `SevMark` |
| Checking | 1 px dashed `--warn` |
| Grayed | label in `--muted` (colour, never opacity) |

**Changes to the spec, both following the brief:**
- The "rule" caption is sentence case, not uppercase (brief §1: no all-caps labels).
- "Checking…" is static, with no pulse (brief §5 allows one moving thing, the awake tile's breathing).

## Disposition (after the redesign and the polish pass)

The owner chose to apply all five (2026-11-29). Checked live in the local demo (emulators, cloud checks on) at 1440x900, 1440x1500 and 390 px.

| # | Finding | Outcome |
|---|---|---|
| 1 | Title row reflows | **Applied.** Identity row (`nowrap`; name hidden on a narrow card, or when it only repeats the room), then the badge row, then the verdict line with the where-badge at its end. |
| 2 | Alarm card off-screen | **Applied.** Alarming cards sort first in the grid (`HubScreen`). Seen live: Hallway and Living room alarms led the grid. |
| 3 | Info match looks like all-clear | **Applied.** Every alert severity has a badge state, info included (accent pill and dot). A live check found the cat card going "Ready" while its rule cooled down; the badge now holds a match for the rule's cooldown. |
| 4 | Band repeats, breaks badly | **Applied.** The band reads "Unattended fire · just now"; the separator wraps with its part. |
| 5 | Control clutter | **Applied.** Shuffle is borderless beside ⋯. |
| Minor | Name repeats the room | **Applied.** |
| Minor | "Edit rules" wraps at 1280 | Not applied: outside the card (Rules card). |
| Minor | Disabled Shuffle doesn't say why | Not applied: P84 owns Shuffle (`web/src/demo`). |
| Minor | `.signin-pitch` contrast | Not applied: sign-in page, outside P91. |
| Persona | No keyboard path to answer an alarm | Not applied: needs focus management on alarm arrival, a separate change. Queued as follow-up. |

Polish pass (Task 7):
- A "Not watching" badge is no longer repeated by a timeless verdict ("Paused") under it.
- The verdict's time ("4 s ago") no longer splits across lines.
- New colour pairs are in `contrast-pairs.json`; all are ≥ 4.5:1 in both themes (lowest: light warn on warn-bg, 4.94).

Live-check fixes:
- `.rule-row` collided with the rules editor's class and drew a stray border; renamed `.card-rules`.
- Chips were squeezed by a wide badge; the chip list now wraps under it.
- "Checks stopped" showed on every card during normal hub start-up; it now reads "Connecting".

Seen at 390 px but outside P91: the hub header crowds, and the page scrolls sideways (shell, P89/P90).
