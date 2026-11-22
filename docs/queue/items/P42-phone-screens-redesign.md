# P42 — Phone screens redesign

Status lives in the index (`../README.md`), not here.

## Why

The Pixel 7a camera node and the alert it receives appear in the video's fire scene. A critical alert has to read at a glance and feel urgent without looking alarming for nothing.

## Sources

- `docs/design/brief.md` (from P39)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.4 (actions and alerts), §5.5
- `web/src/ui/node/`, `web/src/ui/alerts/`, `web/src/ui/household/`

## Decided

- Direction (owner, 2026-11-21): between a bold evolution of the hearth look and a modified identity. Keep the warmth and the meaning colours (teal = on-device, blue = cloud); palette, type, mark and mood may change where the exploration finds something stronger.
- Hackathon rules still bind: English UI, no unlicensed third-party media, logos or fonts. Self-hosted OFL fonts and drawn-for-this-project SVG are fine; no CDN fonts.
- The hub must keep monitoring while the UI changes (P15 anti-goal): no route change away from `/hub`, no browser `alert()`/`confirm()`.
- Touch targets of at least 44 px; checked on the real Pixel 7a.

## Open question

What do a critical alert, its detail (snapshot or clip, acknowledge, escalation countdown) and the camera-node screen look like?

## Done when

- Node, alerts feed, alert detail, household and join screens are restyled to the brief.
- Pixel 7a screenshots of the node and of a critical alert are in this Log.
- `cd web && npm test` and `npm run build` pass.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-21: added by `/superbrainstorming` (UI/UX redesign push). Owner chose all four skills (frontend-design, Vercel web-design-guidelines, ui-ux-pro-max, Impeccable) and a direction between "bold evolution" and "modified identity".
- 2026-11-21: **done.** Spec `docs/superpowers/specs/2026-11-21-p42-phone-screens-design.md`, plan `docs/superpowers/plans/2026-11-21-p42-phone-screens.md`. Owner chose the "live view" node (not a dimmed lamp mode) and approved the spec; built under `--turbo`, inline execution.
  - **What changed:** alert detail per brief §7 (full-width `--crit` block with "Room · time", rule name, alert text; snapshot or clip; verdict line; escalation box; Seen it / False alarm at 52 px; Read aloud). The escalation box (`escalation.ts` + `Countdown.tsx`) counts down to the backup contact by name ("If nobody answers, Dana gets this alert in 0:42."), then "Sending to Dana…", "Sent to Dana at 5:55 PM"; a backup contact sees "this comes to you"; with no backup, "No backup contact yet. Add one". It shows only where the backend will escalate (confirmed, escalate action, under 1 h old) and is not a live region. Feed: cards, red bar + red title only on unanswered critical rows, "On the laptop" / "Cloud confirmed" / "Heard in the cloud" badges, "17:50 · 18 s ago". Node: room as the heading, preview breathes (`.awake`) only while live, "Watching" pill, drawn empty-state SVG (`NodeEmptyArt.tsx`). Household in Members / Backup contacts / Escalation panels with "Primary" / "Backup" pills, 44 px buttons; join is a centred card with the mark.
  - **Verified:** `cd web && npm test` → 113 files, 1207 tests passed; `npm run build` → built; `node scripts/contrast-check.mjs docs/design/contrast-pairs.json` → 0 FAIL. Final whole-branch review by a fresh reviewer: 3 important findings (countdown where the backend never escalates; "sent" with no backup; a backup reading a countdown about themself) fixed test-first, plus the "Add one" link raised to 44 px.
  - **Pixel 7a screenshots** (Chrome on the phone, light and dark): `docs/design/p42/pixel7a-detail-light.png`, `pixel7a-detail-dark.png`, `pixel7a-node-live-light.png`, `pixel7a-node-live-dark.png`. Browser screenshots of all five screens in both themes: `docs/design/p42/*-{light,dark}.png`. They come from a throwaway preview harness (the real components with fixture data, stubbed `firebase/app`), not the deployed app; the node's "Screen may turn off" line there is because a plain-HTTP LAN page has no Wake Lock.
  - **Deferred minors (for P43):** snapshot `<img>` has no width/height; Household Remove/Revoke act without undo; escalate-after input lacks name/inputmode; alert detail's household data is a one-time read; backup name flickers before profiles load; timer still ticks during "Sending…"; answered warning rows keep their `--warn` bar.
  - **Backend follow-up:** `notifyEvent` stamps `escalatedAt` even when no device could be reached (`functions/src/notify.ts`), so "Sent to Dana" can be wrong when Dana never enabled push. A distinct field would let the UI say "Couldn't reach Dana".
