# P14 — Try-the-demo household

Status lives in the index (`../README.md`), not here.

## Why

Rules §6 require free, unrestricted testing access. Judges have only Chrome, and maybe no Nano.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §2 item 5 (Try the demo)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.3 (Nano unavailable flow)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §3 (testing access, no secrets)

## Decided

- "Try the demo" signs in anonymously and seeds a demo household from bundled clips.
- A per-household daily cloud cap comes from Remote Config.
- ~~Guests use the shared demo household; they no longer get a `households/{uid}` of their own (added 2026-11-18, from P03).~~ Replaced 2026-11-28 (owner, approach A): each guest gets their own temporary demo household; a daily function deletes guest households older than 24 h, and one run clears the old ones. *Reason: the hub runs only on the owner's own household, and a shared one would mix judges' alerts and presence.*

## Open question

Seeding and reset; looping clips as sources; what a judge without Nano sees; how caps are enforced.

## Done when

- On a fresh Chrome profile on the hosted URL, one click opens a demo household where fire, cat, fall and baby-crying events fire from bundled clips.
- On a machine without Nano, the pause or consent flow is clear and the cloud mode still demonstrates the rules.
- The cap is enforced, and it is changeable via Remote Config.
- Guest households older than 24 h are deleted by a daily function (Firestore subtree, Storage objects, anonymous user), and the guest households created before this item are removed once.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-18 amendment: P03 creates a household per guest ("Continue as guest"), so they pile up. Owner agreed this item replaces that with the shared demo household and cleans up the existing guest households once. Added to *Decided* and *Done when*.
- 2026-11-28: owner picked approach A (per-guest temporary demo household, swept after 24 h) over the shared household; *Decided* and *Done when* amended. Spec: `docs/superpowers/specs/2026-11-28-p14-try-the-demo-household-design.md`.
- 2026-11-28: Spec approved by owner: docs/superpowers/specs/2026-11-28-p14-try-the-demo-household-design.md
- 2026-11-28: built and verified on the emulators (branch `P14-try-the-demo-household-items-p14-try-the`, dispatched session `62fcabcb-434a-4f84-8612-ceb3bae5b423`). Plan: `docs/superpowers/plans/2026-11-28-p14-try-the-demo-household.md`.
  - **What changed:** "Try the demo" replaces "Continue as guest" (guest sign-in, `seedDemo`, then `/hub`; the click also turns sound on). Guests get "Restart the demo" in the mode picker (new guest, full load of `/hub`). `web/src/demo/`: clip catalogue, seeder (4 file cameras in separate rooms, custom rule "Cat on the kitchen counter" with bark, 120 s cooldowns for unattended-fire / person-fallen / baby-crying, 30 s unattended window). File sources fall back to `/demo/<clip>`, with no picker or binding. `web/vite/demoClips.ts` serves `assets/demo/` at `/demo/` in dev and emits it into `dist/demo/`. New `assets/demo/fall-hold.mp4` (fall + 45 s last-frame hold): person-fallen needs 30 s still, which a 12 s loop never gives. The Nano pause banner and the hub's compact strip tell guests the cameras are demo clips. `functions/src/guestSweep.ts` with `sweepGuests`, every 24 h: guest households older than 24 h lose their Storage files, Auth user and Firestore subtree. Its first run also clears the old guest households.
  - **Verified:** `cd web && npm test` 159 files, 2090 passed (+1 expected fail); `npm run build` ok; `npm run test:rules` 177 passed; `cd functions && npm test` 102 passed, `npm run test:emulator` 101 passed; `bash assets/check.sh` OK.
  - **E2E (emulators, Playwright Chromium without Nano):** one click opens the hub with 4 live clips. After the one-click cloud consent, all four rules fired in about 3 min: baby crying, cat on the counter (bark), unattended fire (after 30 s), person fallen. Restart gave a new uid. The Hosting emulator serves `/demo/fall.mp4` as `video/mp4`. Screenshots: `docs/evidence/p14/`.
  - **Cap:** unchanged P50 mechanism (`cloud_daily_calls` 800, `cloud_daily_frames` 300, `cloud_enabled`), per browser, from Remote Config; covered by `config`/`cap` tests.
  - **Final review:** fresh reviewer (opus): 0 Critical, 1 Important. It was fixed: a seed failure after sign-in hid the error, and a failed restart now also shows its error. Deferred minors: no test for resuming a half-finished seed; the dev clip server has no Range support (Safari dev only); a guest whose household is swept mid-session gets no "demo expired" message.
  - **Not done yet (needs owner approval):** deploy hosting + functions (`sweepGuests`) to `hearthguard-2026`, then the fresh-profile check on the hosted URL. The first sweep run deletes the existing guest households. *Done when* items 1 and 4 wait on that.
- 2026-11-28 (after the hub-critique merge):
  - The demo line sits in the hub's compact status strip.
  - Rooms now match their clips: the fire clip is the "Living room camera" (`demo-living`) and the cat is the "Kitchen camera".
  - A guest's empty hub offers "Add the demo cameras" in the `emptyExtra` slot: it re-seeds, then reloads.
  - Verified: `cd web && npm test` 2093 passed (+1 expected fail), build ok, `npm run test:rules` 177, functions 102 unit / 101 emulator.
  - E2E on the emulators: empty hub → "Add the demo cameras" → 4 cameras, each named for its room (`docs/evidence/p14/2026-11-28-demo-hub-rooms.png`).
- 2026-11-28 (owner's three fixes before deploy):
  - **Rooms:** each room now matches its clip: Living room (tree fire), Kitchen (cat), Hallway (fall), Nursery (baby).
  - **First fire:**
    - Why: the first fire was "people present" because of the P05 start floor. A room nobody has been seen in counts as attended for the first unattended window after the hub starts. The fire clip has no person, and its room is not shared.
    - Fix: the seed records "last person seen 10 min ago" in the Living room, so the first fire is "Unattended fire" (2 s after consent in the final run).
  - **Digest:**
    - Why: this was not a merge regression; DigestCard matches master. Right after a reload, "since" became the moment the hub was last seen, so the card said "Nothing happened while you were out · 0 events" next to events that had arrived while someone was watching.
    - Fix: a gap under 2 min (a reload, a quick tab switch) is not "out", so the card reads "The last 24 hours" (`wasAway`, `AWAY_MIN_MS`).
  - **Alert text:** `inRoom()` names the place once ("Cat on the kitchen counter.", not "... in the Kitchen counter."). It is used in local alert text, router fallbacks, read-aloud and the status strip headline.
  - **Cat clip:**
    - Why: captured request bodies showed the jump at each 13 s loop restart is motion, so a triggered frame of the empty counter took every 10 s cloud slot.
    - Fix: the cat camera plays `demo/cat-counter-hold.mp4` (+30 s hold, licence row and check added).
  - **Empty hub:** a guest's empty hub offers "Add the demo cameras".
  - **Verified:**
    - `cd web && npm test` 2101 passed (+1 expected fail); build ok (`dist/demo` has the 4 clips); `npm run test:rules` 178.
    - `cd functions && npm test` 102, `npm run test:emulator` 101; `bash assets/check.sh` OK.
  - **E2E (emulators, fresh profile, Chromium without Nano):** after one consent click, Unattended fire fired at +2 s, cat at +20 s, fall at +43 s and baby crying at about +75 s. Screenshots: `docs/evidence/p14/2026-11-28-final-1-first-click-paused.png`, `-final-2-all-rules-fired.png`, `-final-3-after-reload-digest.png`.
  - **Final review:** done earlier (fresh reviewer; Important fixed). The later fixes are each covered by a test that failed first.
  - Owner approved deploying `--only hosting,functions` (including the first `sweepGuests` cleanup). The hosted fresh-profile check follows the deploy.
- 2026-11-28 deployed and checked on the hosted app:
  - **Deploy:** `firebase deploy --only hosting,functions --project hearthguard-2026` from master `f9750e2` (owner-approved). Hosting released 29 files; `sweepGuests` was created, and the 11 existing functions were updated. No rules or Remote Config deploy.
  - **Sweep:** `/demo/*` serves `video/mp4` and `audio/mpeg`. The first `sweepGuests` run was triggered by hand through Cloud Scheduler: `{"deleted":4,"kept":3,"failed":0}`.
  - **Hosted fresh-profile check** (Playwright Chromium without Nano, storage cleared): one click on "Try the demo" opened the hub with the 4 clip cameras and the demo line. After one consent click, Unattended fire, the cat and baby crying fired within about 1 min, and Person fallen at about 5 min. The fall is slower than on the emulators, because the fire camera's matches take priority and fall stillness needs unbroken checks. Screenshots: `docs/evidence/p14/2026-11-28-hosted-1-first-click.png`, `-hosted-2-all-rules-fired.png`.
  - **Console:** the reCAPTCHA CSP report-only message, and `getIceServers` 403 "Guest accounts cannot pair a phone" (both predate P14; P38 may silence the guest ICE call).
