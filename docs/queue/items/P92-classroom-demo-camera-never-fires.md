# P92 — Classroom demo camera never fires

Status lives in the index (`../README.md`), not here.

## Why

In P87's hosted checks, every demo card's rule fired except Classroom ("A person collapsed on the classroom floor"). Its tile showed "Nothing to report" and "last check failed". So the camera is being checked; it is not starved, which makes this different from P79. A judge who picks the Classroom card sees nothing happen.

## Sources

- `docs/evidence/p87/hosted.md` (all three runs)
- `docs/queue/items/P87-demo-camera-picker-3x3-scenario-grid-an.md` (Log, done entry)
- `web/src/demo/catalog.ts` (`demo-classroom`, rule group `classroom`)
- `docs/superpowers/specs/2026-11-29-p84-many-long-demo-clips-design.md` (Scenarios, quality gate)
- `tools/harness/README.md` (On-device mode)

## Decided

- Owner, 2026-11-29: first find out whether the clip or Nano is the cause. Watch the classroom clips, then run them through the harness on-device with the seeded rule text "a person collapsed on the classroom floor".
- If the clip is the problem: better classroom clips through P84's generator (the collapse early and clearly visible).
- If Nano is the problem: make the classroom rule cloud-confirmed, as the waves rule is.

## Open question

Clip or Nano? And what made a check fail ("last check failed")? The `[cloud-confirm]` console log does not cover on-device checks.

## Done when

- The cause is recorded in the Log, with the harness run saved under `docs/evidence/runs/`.
- On the hosted demo (fresh guest, Classroom selected), the Classroom rule fires within 2 minutes.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-29: added from P87's close-out, owner approved.
- 2026-11-30: done (session `a6c3a268-4062-45db-a66a-ec72bcb8775f`; harness runs from session `e578be0e-23f3-4d34-bf65-8902a7b8b221`).
  - **Cause: Nano, through the rule's wording. The clips are fine.**
    - Harness on-device runs on the three P84 classroom clips (`teacher-board-87/90/91`), with the hub's own question set (fire, fall, classroom). The seeded text "a person collapsed on the classroom floor" matched 3 of 15 frames, in both repeats. Nano's notes said "Not a classroom floor". The generic fall question said yes on 13-14 of 15 frames.
    - "A person has collapsed and is lying on the floor" matched 28/30 and 29/30. "...on the floor in the classroom" matched 25/30.
    - Hosted, 13 cameras, every Nano prompt logged: the classroom checks answered q2 (fall) yes and q3 (classroom) no ("Not a classroom floor"). There were 0 failed calls.
    - "Last check failed" came from P101's cause (Nano ended its answers early), fixed on master before this branch.
    - Runs: `docs/evidence/runs/2026-11-30-p92-classroom-on-device*.json`, `docs/evidence/runs/2026-11-30-p92-hosted-13-cameras-nano-log.json`.
    - The owner's fallback (cloud-confirm) was not used. `confirmInCloud` only verifies a Nano match, so it cannot rescue a miss.
  - **Fix:**
    - The demo classroom rule's `detect` is now "A person has collapsed and is lying on the floor", word for word the harness rule `classroom-collapsed`.
    - `seed.ts` rewrites households seeded with the old text (a `STALE_DETECT` map by rule id, replacing the single P84 creek constant).
    - The card stays on-device.
  - **Tests:**
    - `cd web && npm test`: 183 files, 2564 passed, plus 1 expected fail. `npm run build`: ok.
    - `cd tools/harness && npx vitest run`: 154/154.
  - **Review:** fresh reviewer (opus) found 0 Critical, 1 Important (fixed), 3 Minor.
    - Important, fixed: the harness P53 count test failed on the new 3-clip rule. It is now exempted by name as evidence-only. The test failed first (1/154), then passed (154/154).
    - Deferred minors: `classroom-collapsed` has no negative clips; the old-text seed test uses `toMatchObject`; the catalog comment hard-codes "28-29 of 30".
  - **Rulings:**
    - The `STALE_DETECT` lookup is guarded with `Object.hasOwn`. A plain index matched `undefined` for rules with no entry, which 2 existing tests caught.
    - P91's label overwrite on reseed is left as is.
  - **Hosted check (Done when, second bullet):** waits for the deploy from master after landing.
  - Spec: `docs/superpowers/specs/2026-11-30-p92-classroom-rule-wording-design.md`. Plan: `docs/superpowers/plans/2026-11-30-p92-classroom-rule-wording.md`.
  - 2026-11-30 (hosted check, after deploying master `04cb0f6`; the live bundle has the new wording): fresh demo guest in Browser 1 with Gemini Nano, only Classroom selected. "Person collapsed in the classroom" fired within 39 s of Start, on this laptop: 4 on-device checks, 0 cloud double-checks. Screenshot: `docs/evidence/p92/hosted-fresh-guest-classroom-fired.jpg`. Done when: met.
