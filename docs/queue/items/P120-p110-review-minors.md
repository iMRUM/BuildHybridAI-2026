# P120 — P110 review minors

Status lives in the index (`../README.md`), not here.

## Why

P110's final review left three minor findings in how the hub shows a pending alarm and an old warning. None of them is on the demo path: the demo hub always has a router, and the rest are cosmetic. So the owner had it added as deferred (2026-11-30).

## Sources

- `docs/superpowers/specs/2026-11-30-p110-pending-alarm-agrees-design.md`
- `docs/queue/items/P110-hub-band-and-tile-colour-agree-with-the.md` (Log, "Deferred minors")
- `web/src/ui/hub/verdict.ts` (`tileVerdict` fallback, `leadEvent`), `web/src/ui/hub/hubState.ts` (`hubStatus`), `web/src/ui/hub/badges.ts`, `web/src/ui/hub/HubScreen.tsx` (`alarming`)

## Decided

Owner approved adding it, deferred (2026-11-30). Handle the three:

1. **Disconnected hub, line vs badge.** With no router decisions (`decisions` null) and `now` set, `leadEvent` skips a warning older than `ALERT_WINDOW_MS`. `tileVerdict` then falls back to the source's newest event and still shows "⚠ <warning>", while `cardBadges` shows Connecting. Apply the same window in the fallback, so the line and the badge agree (P103).
2. **Several pending criticals.** The band names only the first pending critical, with no "and N more" the way alarms get one.
3. **`alarming` set.** A camera with a pending critical is no longer sorted first or held awake in `HubScreen.tsx`. This is intended (nobody has been alerted yet). Document it in a comment and pin it with a test.

## Open question

Item 2: count the other pending checks ("and 1 more being checked"), or list only the first?

## Done when

- Each of the three is fixed or documented, with a test for 1 and 2.
- `cd web && npm test` passes.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-30: added via /superbrainstorming extend from P110's final review, deferred (owner: not required for the demo).
