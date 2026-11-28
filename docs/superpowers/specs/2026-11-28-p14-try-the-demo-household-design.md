# P14 — Try-the-demo household (design)

Item: `docs/queue/items/P14-try-the-demo-household.md`. Approved approach: A (owner, 2026-11-28).

## Intent

Rules §6 require free, unrestricted testing. A judge has only Chrome, usually without Nano. Today a guest lands on an empty hub ("On-device AI unavailable — cameras paused", no cameras, Add → Video asks for a file, bundled clips are not served by the hosted app). Goal: one click on a fresh profile opens a demo household where unattended fire, cat on the counter, fall and baby crying fire from bundled clips, and the on-device/cloud story is visible, with Nano or in consented, capped cloud-vision mode.

## Goals

- "Try the demo" on the sign-in screen: anonymous sign-in, a seeded household, straight to the hub.
- Four bundled clip cameras, served by Hosting, that play with no file picker and survive a reload.
- Demo timings that let every rule fire within the first minutes and again after missing it.
- Without Nano: the pause banner says these are bundled demo clips; one click turns on capped cloud vision.
- Guest households are temporary: a daily function deletes those older than 24 h; one run clears the old guest households.
- The cloud cap is enforced and changeable via Remote Config (already true via P50; kept and verified).

## Non-goals

- Phone pairing for guests. The guided tour (P38). Restyling hub components (a parallel branch `hub-critique-fixes` owns HubScreen, hub.css, timeline, HybridPanel, banners, copy).
- Server-side cap enforcement (the cap stays per browser; the RC kill switch and the budget alert are the backstop).

## Anti-goals

- Cloud vision without an explicit click (settled, spec §5.3).
- Any deploy or production write without the owner's explicit approval. Develop against the emulators.
- Duplicating the clips in git, or unlicensed media.

## Approaches

- **A (picked): one temporary household per guest, swept after 24 h.** The hub already runs only on `households/{uid}` with the user as owner (`HubScreen.tsx:93`, router keyed by uid), so the guest's own household fits with almost no hub change; judges stay apart.
- B: one shared demo household (the item's earlier *Decided*). Rejected: the hub would have to run in a household it does not own, and judges would see each other's alerts and presence (one judge's person in the hallway would make another's fire "attended").

The item's *Decided* line "Guests use the shared demo household; no `households/{uid}`" is replaced by: "Guests get their own temporary demo household; a daily function deletes guest households older than 24 h, and one run clears the old ones." *Done when* item 4 is amended to match.

## Design

### Entry points (owner-approved calls 1)

- `SignIn`: "Continue as guest" is replaced by "Try the demo", wired through the existing `demo` prop / `FirstScreenFooter` slot (P40 made the footer the primary CTA; the builder puts the single demo button there and removes the guest button). Click: `signInAnonymously` → `ensureHousehold` → `seedDemo` → navigate to `/hub`.
- `ModePicker` for an anonymous user: the footer action is "Restart the demo": sign out, sign in anonymously again (new uid, new household), seed, go to `/hub`. The old household is left for the sweep.
- A busy state on the button while seeding; a seeding error shows in the existing error banner with Retry by clicking again.

### Seeding (`web/src/demo/`)

`seedDemo(db, hid)`, idempotent (fixed ids, `setDoc`/merge), run only for an anonymous household:

| Source id | Name | Room | Clip | Modalities |
|---|---|---|---|---|
| `demo-kitchen` | Kitchen camera | Kitchen | `fire-unattended.mp4` | video |
| `demo-counter` | Counter camera | Kitchen counter | `cat-counter.mp4` | video |
| `demo-hallway` | Hallway camera | Hallway | `fall.mp4` | video |
| `demo-nursery` | Nursery mic | Nursery | `baby-crying.mp3` | audio |

- All are `kind: "file"`. Rooms are distinct so presence in one clip never marks another room attended.
- Custom rule `demo-cat-counter`: "Cat on the kitchen counter", visual, detect "a cat on the kitchen counter", sources `["demo-counter"]`, severity `info`, actions `[{ type: "sound", sound: "bark", on: "detecting" }]`, cooldown 120 s, `confirmInCloud: false`.
- Built-in overrides: `cooldownSec: 120` for unattended-fire, person-fallen, baby-crying (and any built-in the builder finds would otherwise block the demo for > 2 min).
- Household settings: `unattendedWindowSec: 30` (rules minimum), so the fire counts as unattended 30 s after the hub starts instead of 120 s (owner-approved call 2).
- `fire-attended.mp4` and `smoke-alarm.mp3` are not seeded (keeps cloud frames down); builder may add fire-attended later if cheap.

### Clips without a file picker

- `sources/file.ts` `createFileSource` falls back to `demoClipUrl(doc.id)` (from `web/src/demo`) after the picked file and the binding, so demo cameras work with blocked localStorage and after a reload. No binding is written.
- Hosting: the build copies `assets/demo/{fire-unattended,cat-counter,fall}.mp4` and `baby-crying.mp3` to `dist/demo/` and the dev server serves them at `/demo/` (a small Vite plugin; owner-approved call 4). No copies in git. The Hosting rewrite `/!(assets)` must not swallow `/demo/*` files (Hosting serves existing files before rewrites; verify with the emulator).
- Licences: `assets/LICENSES.md` already lists all four; `web/public` gets no new media.

### Without Nano (owner-approved call 3)

- Consent stays one explicit click (existing `CloudVisionConsent`).
- In a demo household the pause banner adds one line: "These cameras are bundled demo clips, not your camera. Turn on cloud vision to see the rules fire (capped)." Passed in as a small flag/prop (e.g. a demo flag read by `NanoPauseBanner` from `web/src/demo`), no restyle.
- Audio (baby crying) always goes to the cloud and works without consent, as today.

### Cap

- Unchanged mechanism (P50): per-browser daily caps from RC `cloud_daily_calls`, `cloud_daily_frames`, kill switch `cloud_enabled`, refreshed every 15 min. The spec verifies it: a test with RC values lowered stops cloud calls, and `remoteconfig.template.json` documents the keys. No new keys unless the builder finds the template lacks them.
- Budget: 3 video cameras × 1 frame / 10 s = 18 frames/min in cloud-vision mode; the default 300 frames/day lasts ~17 min per browser. Acceptable for a demo; tunable in RC.

### Guest household sweep (`functions/`)

- `sweepGuestHouseholds`: scheduled daily (`onSchedule`, us-central1). Finds `households` with `anonymous == true` and `createdAt` older than 24 h (query on `createdAt` and filter `anonymous` in code, or a composite index: builder's call), and for each: `recursiveDelete` the doc and its subcollections, delete Storage objects under `households/{hid}/`, delete the anonymous Auth user (ignore not-found). Batched with a per-run limit and logging of counts.
- One-time clear: the same logic, exposed as a script (`functions/scripts/` or `node` with Admin SDK) the owner runs once with approval, or simply the first scheduled run after deploy. Run against the emulator first.
- `firestore.rules`: no change needed for creation (guests already create `households/{uid}` with `anonymous: true`); the builder confirms anonymous primaries can write sources, rules, settings and events, and Storage rules let the demo hid upload snapshots (push rules upload, knowledge-log P14 note). Rules changes, if any, go through the `firestore-rules-author` workflow with emulator tests.

## Testing

- Unit: `seedDemo` writes the table above (emulator or fake db); `createFileSource` fallback; SignIn/ModePicker wiring (button labels, anonymous-only restart); banner line only in demo.
- Rules tests (`npm run test:rules`): anonymous primary seeds and writes events.
- Functions: sweep unit test with fakes, plus emulator test (deletes old anonymous, keeps fresh and non-anonymous).
- Manual in the emulator via the dev server on a fresh Chrome profile: click → hub with 4 live clips; with cloud vision on, fire, cat (bark), fall and baby crying each produce an event within a few minutes; reload keeps cameras.
- Hosted check on a fresh profile is P38's, after the owner approves a deploy.

## Left to the builder

Exact copy lengths, plugin shape, sweep query/index, per-run limits, whether extra built-in cooldown overrides are needed, test structure.

## Process

- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P14` first.
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**). Dispatched: ask the user in plain text and end your turn, not with `AskUserQuestion`; end each choice or approval with the `Choices:` line. Run helper agents in the foreground. Never merge into the default branch: `/pick done` ends with a ready line and the dispatcher lands the branch.
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of `superpowers:writing-plans`.
- No deploys (hosting, rules, functions, Remote Config) and no production writes without the owner's explicit approval.
