# P10 — Push alerts and alerts view

Status lives in the index (`../README.md`), not here.

## Why

The caregiver's side of the product. An alert that never reaches a phone does not save a house.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.4 (push, acknowledgement, snapshot rule, retention)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.5 (alerts mode)

## Decided

- A Cloud Function triggered when an event is created sends FCM web push to primary members.
- Snapshots are uploaded only for rules with a push action or for escalated events; they are deleted after 7 days.

## Open question

Does web push work reliably on the Pixel 7a from an installed web app? What does the alert screen contain?

## Done when

- A test event produces a push notification on the Pixel 7a within a few seconds.
- The installable alerts view lists events with snapshot and alert text; Seen it and False alarm update the event.
- Storage rules and the 7-day cleanup are in place; a sound-only event uploads no snapshot (verified).

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

### 2026-11-18 — done

- **Spec:** `docs/superpowers/specs/2026-11-18-p10-push-alerts-and-alerts-view-design.md`
- **Plan:** `docs/superpowers/plans/2026-11-18-p10-push-alerts-and-alerts-view.md`
- **Session:** `b76f7cf1-6531-444b-97bf-82745c2d00de`. The plan was executed subagent-driven.
- **Changed:**
  - **Push function:** `functions/` holds `onEventWritten`, 2nd gen, us-central1, with `retry:true`. It sends a text-only FCM web push to the primaries' devices when an event is `confirmed` and has a `push` action.
    - A lease doc (`pushClaims/{eventId}`) prevents duplicate sends; only the lease's owner can release it.
    - Dead tokens are pruned.
  - **Alerts app:** `web/src/alerts/` (push registration with token refresh on mount, snapshot helpers), `web/src/ui/alerts/` (feed, detail, push card), the hand-written messaging service worker, the manifest and the icons. It is installable as an app.
  - **Rules:**
    - Firestore rules for `members/{uid}/devices`.
    - `storage.rules`: snapshots are readable by members. Only a primary can create one, and only when the event's actions include push or escalate. Files are JPEG/PNG, under 2 MiB, and create-only.
    - `storage.lifecycle.json`: 7-day deletion.
    - `storage.cors.json`.
  - **Tooling:**
    - `functions/scripts/push-test.mjs`.
    - `firebase.test.json`: isolated emulator ports, so parallel worktrees don't collide.
- **Tests (after merging master with P08/P22):**
  - web: 467/467
  - rules (Firestore and Storage emulators): 90/90
  - functions unit: 16/16
  - functions emulator: 14/14
  - `vite build`: OK
- **Deployed** functions, hosting, Firestore rules and indexes, and Storage rules to hearthguard-2026. The lifecycle rule and CORS were applied with gcloud. The Storage service agent was granted `roles/firebaserules.firestoreServiceAgent`. Remote Config was NOT deployed.
- **Done when, verified on the owner's Pixel 7a:**
  1. Push timing: `createdAt`→`notifiedAt` took 1.4 s and 2.2 s. The notification reached the locked screen within a few seconds.
  2. Tapping the notification opened the detail in the installed app with the snapshot. Seen it → `ack.kind=seen`, and False alarm → `false_alarm`, confirmed in Firestore.
  3. Storage rules and the 7-day lifecycle are live (`gcloud storage buckets describe`). A sound-only event (`Yd3MePsyN5ve5b94XKnS`) has no object, `snapshotPath` null and `notifiedAt` null.
- **Open question answered:** web push works reliably on the Pixel 7a from the installed app, on the lock screen.
- **Reviews:**
  - Every task passed its own review. Task 3 needed a robustness round (keep retrying through live leases); Task 6 needed one fix (stable snapshot loader).
  - The final whole-branch review (opus) asked for fixes: token refresh, safe pruning, the verdict line, the icon and CORS notes. All were done and re-reviewed, and the result was approved.
