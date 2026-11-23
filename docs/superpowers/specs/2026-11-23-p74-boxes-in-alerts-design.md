# P74 — Boxes in event snapshots and alerts — design (short)

Date: 2026-11-23. Item: `docs/queue/items/P74-boxes-in-event-snapshots-and-alerts.md`. Follows P72 (`docs/superpowers/specs/2026-11-23-p72-bounding-box-overlay-design.md`).

## Session lines (keep through plan and execution)

- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- When the chain reaches `superpowers:finishing-a-development-branch`, run `/pick done P74` first, which closes the item and then finishes the branch.
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute docs/superpowers/specs/2026-11-23-p74-boxes-in-alerts-design.md` in place of `superpowers:writing-plans`.

## Intent

P72 draws Gemini's labelled boxes on the hub tile only. The person who gets the alert, on the Pixel or in the alerts view, sees the snapshot without boxes, so they see less than the hub: not where the flame is, nor who is in the room. P74 carries the same boxes with the event and draws them over the alert's snapshot.

## Goals

- A confirmed event from a box-enabled source shows its snapshot on the alert page (`AlertDetail`) with the cloud's labelled boxes lined up.
- Phone pushes stay text-only. Tapping one opens the same alert page, which covers both "on the phone" and "the alerts view".

## Non-goals

- Boxes on events from tiles with **Show boxes** off (owner, 2026-11-23: boxes travel only with the toggle on).
- Boxes from Nano, boxes on audio events, any call made only to get boxes.
- Drawing boxes into the JPEG, or attaching them to the Storage object.

## Anti-goals

- Any change to prompts, schemas, calls or costs when the toggle is off. P72's off path stays byte-for-byte the same.
- Delaying the snapshot upload or the alert while waiting for boxes (P24: the alert never waits).
- Boxes that don't line up with the picture.

## Facts found (answers to the item's open questions)

- **Frame match:** yes. The snapshot is the trigger frame `c.jpeg`. The ring pushes it at `c.at`, and `recentFrames()` returns frames at or before `c.at`, oldest first. So the confirm's last frame, the one its boxes describe (`boxesAt = c.at`), is the snapshot. On the cloud-vision path the boxes also describe `c.jpeg`.
- **Toggle:** boxes travel only when the tile's toggle is on (owner).
- **Storage:** on the event's cloud verdict (owner, approach A below).

## Approaches

- **A. `event.cloud.boxes`, in the verdict write that already happens (chosen by the owner).** No new write or path. The rules already make the verdict set-once, so the boxes inherit it. Cost: `isValidCloudVerdict` grows an optional `boxes` list check.
- **B. A top-level `boxes` field on the event.** Leaves the verdict shape alone, but needs its own "set once, only together with the verdict" rule. More rule surface.
- **C. Storage custom metadata on the snapshot object.** Needs a second write after the confirm, a `storage.rules` change and handling for an upload-versus-metadata race. Rejected.
- **Dropped: burning boxes into the JPEG.** The upload would wait on the cloud, which breaks P24.

## Design

### Model and repo (`web/src/rules`)

- `CloudVerdict` gains an optional `boxes?: StoredBox[]`, where `StoredBox = { label: string; box: [n, n, n, n]; kind: "rule" | "person" }`. No `ruleId`: the event already names its rule.
- `boundCloudVerdict` keeps `boxes` only when the list is non-empty. It clamps each box with the same limits as `parseBoxes`: at most 8 boxes, labels of 24 characters or fewer, integers 0..1000. With no boxes, the written object is exactly today's (no `boxes` key).

### Router (`web/src/inference/router`)

- **Confirm path:** when `wantBoxes && r.ok`, `recordCloudVerdict` gets `toCloudVerdict(r)` plus `boxes: r.boxes`.
- **Cloud-vision path:** `createEvent`'s `cloud` gets this rule's boxes from the parsed reply. Those are the boxes whose `ruleId` is the rule's, plus every person box. This applies only when the source is box-enabled.
- **Toggle off:** the written verdict is unchanged.
- **Tests:**
  - With the toggle off then on, the same trigger sequence makes the same number of cloud calls.
  - With the toggle on, the verdict write carries the boxes.
  - With the toggle off, the verdict write equals today's exactly.

### Rules (`firestore.rules`)

- `isValidCloudVerdict` allows an optional `boxes` key: a list of at most 8 entries. Each entry is a map with exactly `label`, `box` and `kind`:
  - `label` is a string of 1 to 24 characters;
  - `box` is a list of 4 integers from 0 to 1000;
  - `kind` is `"rule"` or `"person"`.
- The rules language has no loops, so this is 8 index-guarded checks.
- **Rules tests** (`web/test/firestore.rules.test.ts`):
  - a valid verdict with boxes is accepted on create and on the pending → confirmed update;
  - refused: 9 boxes, a bad coordinate (−1, 1001, a non-integer, 3 numbers), an unknown kind, a long label, an extra key;
  - a verdict without boxes is still accepted.

### Alert page (`web/src/ui/alerts`)

- When `ev.cloud?.boxes` is non-empty and the snapshot has loaded, draw the boxes over the `<img>`, with a small caption "Boxes from the cloud check".
- **Overlay:** reuse P72's overlay. Generalise `BoxOverlay` so it measures an `<img>` (`naturalWidth`/`naturalHeight`) as well as a `<video>`. The alert image is not cropped, so its placement uses a contain/fill rectangle, not the tile's cover crop. The builder can factor out a shared mapping instead.
- Events with no boxes render exactly as today.
- **Component test:** with boxes, a loaded snapshot shows labelled boxes; without them, the markup is unchanged.

### Deploy and check

- Deploy the rules and hosting to `hearthguard-2026`. Before building from this worktree, the owner copies `web/.env*.local` into it with `!`.
- With the fire tile's toggle on, play the fire clip. Then open the alert on the Pixel and check that the boxes line up. Cost: about 1–2 billed confirm calls.

## Amendment (2026-11-23, during execution)

- **Boxes are stored as one string, not a list of maps.** An emulator probe showed the event create and update rules already sit near Firestore's limit of 1000 expressions per request. A single `{label, box, kind}` map checked field by field went over it on the confirm update.
- **Format:** `cloud.boxes` is `"<r|p>|<label 1..24>|ymin,xmin,ymax,xmax"`, at most 8 parts joined by `;`, with coordinates 0..1000.
- **Rules:** `isValidBoxes` checks it with one regex and a length cap of 400. A probe passed 1–8 boxes on both create and update and refused 9.
- **App code:** `web/src/rules/boxCodec.ts` (`encodeBoxes`, `decodeBoxes`) writes and reads it.
  - Labels lose `|` and `;`.
  - Labels also lose emoji and any other character outside the basic plane. A probe showed 8 emoji labels go over the expression limit, while 8 labels of 24 CJK characters pass.
- **Unchanged:** approach A (boxes on the verdict, in the same write) and every goal.
- **Watch for:** any later item that adds checks to event writes may hit the same limit.

## Done when

- A confirmed fire event's alert page, on the Pixel and in the alerts view, shows the snapshot with the cloud's labelled boxes lined up (photo or screenshot in the Log).
- Rules tests cover the new field.
- A router test shows no extra cloud calls, and an unchanged verdict with the toggle off.
- Deployed to `hearthguard-2026` and seen on the Pixel.

## Left to the builder

- Whether to generalise `BoxOverlay` or factor out a shared mapping.
- Caption wording and placement.
- Exact helper names.
