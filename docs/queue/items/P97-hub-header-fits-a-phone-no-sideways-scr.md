# P97 — Hub header fits a phone (no sideways scroll)

Status lives in the index (`../README.md`), not here.

## Why

The P89 Impeccable critique (2026-11-29) found that on a 390px phone the hub's header widens to 541px. The cause is the "Sound is off" chip (`.status-sound`), which is `white-space: nowrap; flex: none`. So the hub page scrolls sideways on phones, including for a judge who opens the hub on a phone. The owner chose to queue it rather than fix it inside P89, whose files did not include the hub.

## Sources

- `web/src/ui/hub/hub.css:25-45` (`.hub-statusbar`, `.status-sound`), `web/src/ui/hub/SoundBanners.tsx` (`SoundIndicator`)
- `web/src/styles.css` header rules and the `@media (max-width: 480px)` block
- The P89 critique findings: `docs/superpowers/specs/2026-11-29-p89-logo-home-design.md`, "Impeccable findings", finding 4
- The Impeccable design skill (`impeccable:impeccable`, `adapt`)

## Decided

- Fix it with Impeccable's `adapt` command (owner, 2026-11-29).

## Open question

On a phone, should the sound chip shrink with an ellipsis, wrap under the status line, or shorten its copy?

## Done when

- At 390x844 the hub (guest demo, sound off) has no horizontal scroll, and the sound chip is still readable with "Turn sound on" reachable.
- The `web/` tests pass.
- It has been checked on the hosted app at 390x844 and 1280x800.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-29: added via /superbrainstorming extend, from the P89 Impeccable critique (finding 4).
