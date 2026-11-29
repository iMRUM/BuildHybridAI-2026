# P91 — Camera card: ready badge and rule chips (Impeccable)

Status lives in the index (`../README.md`), not here.

## Why

The owner (2026-11-29): a camera card should show at a glance what it watches for and which of those things went off. Two parts:

- An Impeccable review, critique and redesign of the hub camera card, applying the recommendations Impeccable makes.
- A badge row on every card: a green **Ready** badge on the left, then one badge per rule applied to that camera, summarized to two or three words (e.g. "Unattended fire", "Cat on counter"), each with a small "rule" caption beneath it so it reads as a rule that is applied and ready. When a condition is met, the Ready badge changes to that alert's type, the rule or rules that matched are highlighted, and the rest are grayed.

## Sources

- `web/src/ui/hub/SourceTile.tsx`, `verdict.ts`, `where.ts`, `hub.css`
- `web/src/rules` (rule model and built-ins)
- `PRODUCT.md`, `docs/design/brief.md`, `docs/design/contrast-pairs.json`
- The Impeccable design skill (`impeccable:impeccable`)

## Decided

- Ready badge on the left, green when armed; it becomes the alert type (with its severity colour) when a condition is met.
- One 2-3 word chip per applied rule, each with a small "rule" caption beneath.
- On a match, the matched chip(s) are highlighted and the others grayed.
- Impeccable's critique of the card is recorded and its fixes applied.

## Open question

Where do the 2-3 word summaries of custom rules come from (a stored short label, the rule writer, a heuristic)? How do chips overflow when a camera has many rules? What does the card show while a check is still running versus confirmed?

## Done when

- Every hub camera card shows Ready plus its rule chips.
- A met condition flips the badge to the alert type and highlights only the matching chip(s), graying the rest.
- The Impeccable critique is recorded and its fixes applied.
- Tests cover the ready, matched and grayed states, and the `web/` tests pass.
- Checked in Chrome on the hosted app, including the demo.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-29: added via /add from an owner request.
- 2026-11-29: built and closed on branch `P91-camera-card-ready-badge-and-rule-chips-i`. Spec `docs/superpowers/specs/2026-11-29-p91-camera-card-ready-badge-and-rule-chips-design.md`, plan `docs/superpowers/plans/2026-11-29-p91-camera-card-ready-badge-and-rule-chips.md`, critique and disposition `docs/design/p91-camera-card-critique.md`. Session `c4af1245-0fc8-4750-9fa7-dfa3f91b700e` (not dispatched).
  - **What changed:** rules have an optional stored short `label` (≤ 24, `firestore.rules` accepts it; built-ins and demo rules have hand-written ones; the rule writer drafts one; the editor has a "Short label" field). A pure `cardBadges()` (`web/src/ui/hub/badges.ts`) derives the status badge (Ready / Checking… / alert type in its severity / Not watching · reason) and per-rule chip states (idle / checking / matched / grayed) from the same decision `tileVerdict` picks (`verdictDecision`, extracted). `RuleBadges.tsx` renders the row ("rule" captions, "+N more" past two rows, silent on critical). The card has a fixed anatomy (identity row, badge row, verdict line with where-badge), alarming cards sort first, the band says what and when only, Shuffle is quiet. All five Impeccable fixes applied (owner's choice).
  - **Owner-approved calls:** stored label; gray "Not watching" with a reason; approach A (separate badge model); all five critique fixes.
  - **Rulings (mine):** open/pending alerts outrank off reasons; router not connected reads "Connecting" (seen live: "Checks stopped" on every card at start-up); a match stays lit while its rule cools, unless answered (seen live: the cat went Ready while on the counter; the router does not ask a cooling rule); label follows drafts only; caption sentence case and no Checking pulse (brief §1, §5).
  - **Tests:** `cd web && npm test` → 177 files, 2357 passed, 1 expected fail (2392 after merging master 16 commits ahead). Emulator `npm run test:rules` → 8 files, 184 passed. `npm run test:texteval` → 71 passed. `npx tsc --noEmit` clean.
  - **Live check (local demo on emulators, cloud checks on, 1440x900, 1440x1500, 390 px):** Ready on idle cards; Living room and Hallway alarms led the grid with outlined critical badges, matched chips and grays; Den "Fire, people present" (warning); Nursery "Baby crying"; Kitchen "Cat on counter" (info). Screenshots in `.worktrees/P91/.playwright-mcp/after-0*.png` (not committed).
  - **Final review (fresh reviewer):** 0 Critical, 4 Important, all fixed with RED→GREEN tests (seed survives rules that predate labels; answered alarm does not hold; chip row re-measures after rules load; cloud-vision at its limit is not Ready), plus one minor graded up (a newer alarm beats a stuck pending). Deferred minors: cooling hold uses all rules and the local clock; "No rules" flashes while rules load; "+N more" can spill and cannot fold; SevMark circular import; `startsWith` name check; null label; seed rewrites labels; IIFE in JSX.
  - **Still to do at landing:** deploy `firestore:rules` (label) then hosting from master, not at the same moment as P95; check in Chrome on the hosted app including the demo (the last *Done when* line).
- 2026-11-29: landed on master `a7ec2fe` (fast-forward). Deployed from master: `firestore:rules` (label) first, then hosting; the live site serves `index-MIAsZ5iF.css`, which carries the badge row. Hosted check (fresh guest "Try the demo", cloud checks on, 1440 px; Claude-in-Chrome had no browser connected, so Playwright's Chrome): every card showed Ready and its chips, "Cat on counter" came from the stored label (deployed rules accept it); then the Living room fire led the grid with band "Unattended fire · just now", outlined critical badge, matched chip and grays; Kitchen "Cat on counter" (info); Den "Fire, people present" (warning); Hallway Ready while its fall was being checked. All *Done when* lines met.
