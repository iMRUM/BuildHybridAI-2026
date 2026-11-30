# P125 Demo Own Camera Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The demo camera picker leads with a showcase section (your camera when one exists, dangerous/calm waves, cat on the counter; the three clips selected by default), the guest's own camera runs as a live tile, and guest households get a 10 + 10 daily cloud-vision frame budget.

**Architecture:** The own camera is a reserved id `demo-own-camera` that rides in the demo selection: the picker detects a camera without prompting, asks permission on tick, saves a local binding, and `applyDemoSelection` writes or deletes a `kind: "local"` source doc. `CloudCaps` gains a module-level guest mode with two per-browser buckets keyed by source id; the hub works out the vision stop per tile and the banner names which budget ran out.

**Tech Stack:** TypeScript, React 19, Vite, Vitest + Testing Library, Firebase (Firestore, Remote Config, AI Logic).

**Spec:** `docs/superpowers/specs/2026-11-30-p125-demo-own-camera-design.md`

## Global Constraints

- English UI. No new design tokens; P87 world (`docs/design/p87-camera-picker.md`): Literata headings, Atkinson body, motion transform/opacity only (enforced by `hubCss.test.ts`), 44 px targets.
- Opening the picker never calls `getUserMedia`; only ticking the own-camera card does.
- No own-camera text, heading or card when the device has no `videoinput` (or `mediaDevices` is missing, or enumeration fails).
- Own camera: id `demo-own-camera`, doc `{ id: "demo-own-camera", name: "Your camera", room: "Your room", kind: "local", modalities: ["video"] }`, never selected by default, not ticked by "Select all".
- `DEFAULT_DEMO_SELECTION` = `["demo-waves", "demo-waves-calm", "demo-counter"]`.
- Guest limits: Remote Config `cloud_guest_clip_frames` and `cloud_guest_own_frames`, defaults 10 and 10. Signed-in households keep `cloud_daily_frames` (300). Guest frames use their own localStorage key and never touch the signed-in frame counter; guest calls still count toward the shared daily call cap.
- `applyDemoSelection` keeps P93 serialisation; the picker saves the own camera's binding before calling it.
- Hosting deploy only from `master` after landing.
- Run tests from `web/`: `npx vitest run <file>`; whole suite `npm test`.

## Review Focus

- `navigator.mediaDevices` missing (phone on plain http over LAN) or `enumerateDevices` rejects: the section shows only the three clip cards and nothing throws. Test in Task 5.
- The guest taps Start while the permission prompt is still open: Start waits (disabled, "Allow camera access…"), and never seeds the own camera without a device id. Test in Task 5.
- A day rolls over: guest buckets reset to 0 like the existing counts. Test in Task 3.
- Remote Config sends junk ("", "abc", "0") for the guest limits: they fall back to 10. Test in Task 3.
- A signed-in owner opens the hub in the same browser after a guest session: guest mode is off and the 300 cap applies. Test in Task 3 (`setGuestCaps(false)`) and Task 4 (HubScreen sets it from `household.anonymous`).

---

### Task 1: Catalog: showcase group, new default, own-camera id

**Files:**
- Modify: `web/src/demo/catalog.ts`
- Test: `web/src/demo/catalog.test.ts`, and update fallout in `web/src/demo/DemoCameraPicker.test.tsx`, `web/src/demo/seed.test.ts`, `web/src/demo/checklist.test.ts` where they assume the four home cameras as default or the old group membership.

**Interfaces:**
- Produces: `DemoGroup = "showcase" | "home" | "sounds" | "outdoors"`; `DEMO_GROUPS[0] = { id: "showcase", label: "Start here" }` (label final after Task 6); `OWN_CAMERA_ID` (defined in `web/src/sources/ownCamera.ts` as `"demo-own-camera"`, re-exported from `catalog.ts`, so the router never imports demo code); `ownCameraDoc(): Source`; `isDemoManaged(id: string): boolean` (catalog ids, retired ids, or `OWN_CAMERA_ID`). `isDemoSource` stays catalog-only (so `DemoShuffle` never offers "Shuffle clip" on the own camera).

- [ ] **Step 1: Write failing tests** in `catalog.test.ts`:
  - `DEFAULT_DEMO_SELECTION` equals `["demo-waves", "demo-waves-calm", "demo-counter"]`.
  - `DEMO_GROUPS.map(g => g.label)` equals `["Start here", "At home", "Sounds", "Science & outdoors"]`; showcase ids equal `["demo-waves", "demo-waves-calm", "demo-counter"]`; home ids equal `["demo-living", "demo-den", "demo-hallway"]`.
  - `ownCameraDoc()` equals the doc in Global Constraints; `isDemoSource(OWN_CAMERA_ID)` is false; `isDemoManaged(OWN_CAMERA_ID)`, `isDemoManaged("demo-creek-calm")`, `isDemoManaged("demo-living")` are true; `isDemoManaged("abc")` is false.
- [ ] **Step 2:** `cd web && npx vitest run src/demo/catalog.test.ts` → FAIL.
- [ ] **Step 3:** Implement: move the three sources to `group: "showcase"` and to the top of `DEMO_SOURCES` (waves, calm waves, counter); `DEFAULT_DEMO_SELECTION` = showcase ids; add the exports above.
- [ ] **Step 4:** Run the catalog test → PASS. Run `npx vitest run src/demo` and update tests that assumed the old default or groups (keep their intent; e.g. "starts a new demo with the showcase cameras selected").
- [ ] **Step 5:** Commit `feat(P125): showcase group leads the demo picker, new default selection`.

### Task 2: Seed handles the own camera

**Files:**
- Modify: `web/src/demo/seed.ts`
- Test: `web/src/demo/seed.test.ts`

**Interfaces:**
- Consumes: `OWN_CAMERA_ID`, `ownCameraDoc`, `isDemoManaged` (Task 1); `removeBinding` from `web/src/sources/bindings.ts`.
- Produces: `applyDemoSelection(db, hid, ids)` accepts `OWN_CAMERA_ID` in `ids`; `currentDemoSelection` returns catalog ids in order followed by `OWN_CAMERA_ID` when its doc exists. Add an optional last parameter `storage?: Storage` to `applyDemoSelection` only if tests need it for `removeBinding`; otherwise use the default storage.

- [ ] **Step 1: Write failing tests:**
  - picked with `OWN_CAMERA_ID` and no doc → `saveSource` called with `ownCameraDoc()`; no demo rule's `sources` contains `OWN_CAMERA_ID`.
  - picked again with the doc present → no second `saveSource` for it.
  - unpicked while the doc exists → `deleteSource(db, hid, OWN_CAMERA_ID)` and its binding is gone from storage; clip cameras unaffected.
  - a guest's own non-demo camera (id `"g-cam"`) is still never deleted.
  - `currentDemoSelection` with docs for `demo-waves` and `demo-own-camera` → `["demo-waves", "demo-own-camera"]`.
- [ ] **Step 2:** `npx vitest run src/demo/seed.test.ts` → FAIL.
- [ ] **Step 3:** Implement in `run`: `have` includes ids where `isDemoManaged(id)`; add the own doc when picked and missing (same phase as other `saveSource` writes); delete it and `removeBinding(OWN_CAMERA_ID)` when unpicked. `isGuestSource` uses `!isDemoManaged(id)`. The flight key already includes the id, so no change to P93 logic.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(P125): demo seed adds and removes the guest's own camera`.

### Task 3: Guest cloud-vision buckets

**Files:**
- Modify: `web/src/inference/router/cap.ts`, `web/src/inference/cloud/config.ts`, `web/src/inference/router/router.ts:357-358`, `remoteconfig.template.json`
- Test: `web/src/inference/router/cap.test.ts` (create if missing, else extend), `web/src/inference/cloud/config.test.ts`

**Interfaces:**
- Consumes: `OWN_CAMERA_ID` from `web/src/sources/ownCamera.ts` (Task 1).
- Produces:
  - `CapLimits` gains `guestClipFrames: number; guestOwnFrames: number` (defaults 10, 10).
  - `setGuestCaps(on: boolean): void`, `guestCaps(): boolean`.
  - `CloudCaps.tryVisionFrame(sourceId, atMs)`: in guest mode counts in bucket `own` (sourceId === `OWN_CAMERA_ID`) or `clips`, under key `hearthguard.guestCloudCaps` `{ day, clips, own }`, plus one call in the shared counter; the 10 s per-camera spacing is unchanged.
  - `CloudCaps.visionStop(atMs, sourceId?)`: guest mode → `"paused"` when disabled; `"limit"` when calls are out; with `sourceId`, `"limit"` when that bucket is out; without, `"limit"` only when both are out. Signed-in mode unchanged.
  - `CloudCaps.guestFrames(atMs): { clips: { used: number; limit: number }; own: { used: number; limit: number } } | null` (null when not guest).
  - `resolveCapLimits` reads `guestClip` and `guestOwn` raw strings; keys `cloud_guest_clip_frames`, `cloud_guest_own_frames`.

- [ ] **Step 1: Write failing tests** (cap.test.ts with an in-memory `KV`):
  - guest: ten frames from `"demo-waves"` (spaced 10 s) pass, the eleventh is refused; `"demo-own-camera"` still passes ten more; `visionStop(at, "demo-waves")` is `"limit"`, `visionStop(at, OWN_CAMERA_ID)` is null, `visionStop(at)` is null; after the own ten, `visionStop(at)` is `"limit"`.
  - guest frames leave `counts(at).frames` at 0 and raise `counts(at).calls`.
  - a new local day resets both buckets.
  - `setGuestCaps(false)` → the 300-frame behaviour as before (an existing test still passes) and `guestFrames` returns null.
  - config: `resolveCapLimits({ guestClip: "abc", guestOwn: "0" })` → 10 and 10; `"25"` → 25.
- [ ] **Step 2:** `npx vitest run src/inference/router/cap.test.ts src/inference/cloud/config.test.ts` → FAIL.
- [ ] **Step 3:** Implement; in `router.ts` call `caps.visionStop(c.at, a.source.id)`. Add both keys to `remoteconfig.template.json` (`"10"`, NUMBER, description "Daily cloud-vision frames per browser for a demo guest's clip cameras (P125)" / "...for a demo guest's own camera (P125)").
- [ ] **Step 4:** Run those tests and `npx vitest run src/inference` → PASS.
- [ ] **Step 5:** Commit `feat(P125): guest households get 10 + 10 daily cloud-vision frames`.

### Task 4: Hub uses guest mode, per-tile stop, banner names the budget

**Files:**
- Modify: `web/src/ui/hub/HubScreen.tsx` (around 233, 335-336, the tile map), `web/src/ui/hub/CloudStopBanner.tsx`
- Test: `web/src/ui/hub/CloudStopBanner.test.tsx`, `web/src/ui/hub/HubScreen.test.tsx`

**Interfaces:**
- Consumes: `setGuestCaps`, `CloudCaps.visionStop(atMs, sourceId?)`, `CloudCaps.guestFrames` (Task 3); `OWN_CAMERA_ID`.
- Produces: `CloudStopBanner` props gain `ownCamera?: boolean`; its `Caps` type gains `guestFrames?(atMs): ReturnType<CloudCaps["guestFrames"]>`.

- [ ] **Step 1: Write failing tests:**
  - Banner, guest caps with clips out and own not, `vision`, `ownCamera` → text contains "Demo clips used today's 10 cloud frames" and "Your camera keeps going".
  - Banner, clips out, `ownCamera` false → "Demo clips used today's 10 cloud frames" and no "Your camera".
  - Banner, own out, clips not → "Your camera used today's 10 cloud frames".
  - Banner, both out → names both budgets and "resume at midnight".
  - HubScreen renders a guest household → `guestCaps()` true; a signed-in one → false (and back to false on unmount).
- [ ] **Step 2:** Run those tests → FAIL.
- [ ] **Step 3:** Implement: `useEffect(() => { setGuestCaps(!!household.anonymous); return () => setGuestCaps(false); }, [household.anonymous])` at the level that knows the household (the component that passes `demo=`). In the tile map pass `badges={cardBadges({ ..., hub: { ...badgeHub, visionStop: snap.state === "cloud-vision" ? (stop ?? caps.visionStop(now, v.source.id)) : null } })}`; the hub-wide `visionStop` stays for other uses. Banner: guest branch before the existing frame wording, numbers from `guestFrames().*.limit`. Pass `ownCamera={tiles.some(v => v.source.id === OWN_CAMERA_ID)}` and the hub's `caps`.
- [ ] **Step 4:** Run → PASS; `npx vitest run src/ui/hub` → PASS.
- [ ] **Step 5:** Commit `feat(P125): hub shows each demo budget's stop on its own cameras`.

### Task 5: The own-camera card in the picker

**Files:**
- Create: `web/src/demo/ownCamera.ts` (detection, permission, granted check)
- Modify: `web/src/demo/DemoCameraPicker.tsx`, `web/src/demo/demo.css`
- Test: `web/src/demo/ownCamera.test.ts`, `web/src/demo/DemoCameraPicker.test.tsx`

**Interfaces:**
- Consumes: `OWN_CAMERA_ID` (Task 1), `saveBinding` (`sources/bindings.ts`), `probeNano` (`ui/hub/nanoProbe.ts`).
- Produces:
  - `hasCamera(md?: MediaDevices): Promise<boolean>` (false on missing API or rejection; never calls `getUserMedia`).
  - `openOwnCamera(md?: MediaDevices): Promise<{ stream: MediaStream; deviceId: string }>` (`{ video: { facingMode: "environment" } }`, then `{ video: true }`; deviceId from `track.getSettings().deviceId`).
  - `cameraGranted(perms?: Permissions): Promise<boolean>` (`permissions.query({ name: "camera" })`, false on any error).
  - Picker props gain `media?: MediaDevices`, `permissions?: Permissions`, `nano?: () => Promise<boolean>`, `storage?: Storage`.
- Card states: `off` (line-art camera), `asking` ("Allow camera access in the browser prompt"), `on` (live muted preview), `blocked` (unticked, "Camera access was blocked. Allow it in the site settings to use your camera."). Title "This device's camera", rule "Your room, checked live by the same rules", tag "On-device" (Nano available) or "Cloud-checked · 10 frames today" (else; number from `capLimits().guestOwnFrames`). Copy is final after Task 6.

- [ ] **Step 1: Write failing tests:**
  - ownCamera: `hasCamera` true with a `videoinput`, false with only `audioinput`, false when `enumerateDevices` rejects, false when `md` undefined; `getUserMedia` never called by `hasCamera`.
  - Picker, no camera → no element matching `/your camera|this device's camera/i`, and the "Start here" heading with three cards.
  - Picker, camera → card present with `aria-pressed="false"`, `getUserMedia` not called; new demo pre-ticks exactly waves, calm waves, cat; "Select all" does not tick the own card.
  - tick → `getUserMedia` called once; while pending, Start is disabled; on resolve the card is pressed and Start (`Start with 4 cameras`) calls `apply` with `[...showcase, "demo-own-camera"]` after the binding `{ videoDeviceId }` is saved.
  - tick and reject → card unpressed, blocked message shown.
  - "Change cameras" with `current` returning `["demo-own-camera"]` and `cameraGranted` false → card pressed, `getUserMedia` not called; Start does not overwrite the existing binding.
  - leaving the picker (unmount) stops the preview's tracks.
- [ ] **Step 2:** `npx vitest run src/demo/ownCamera.test.ts src/demo/DemoCameraPicker.test.tsx` → FAIL.
- [ ] **Step 3:** Implement: render the own card first in the showcase group's grid when `hasCamera` resolves true; keep its state outside `selected` for asking/blocked, but put `OWN_CAMERA_ID` in `selected` when on; on Start, `saveBinding(OWN_CAMERA_ID, { videoDeviceId })` if a new device id was granted this visit, stop the preview, then `apply(ids)`. Reduced motion does not freeze the live preview. CSS for the line-art poster and the state line only, reusing `.demo-card` styles.
- [ ] **Step 4:** Run → PASS; `npx vitest run src/demo` → PASS.
- [ ] **Step 5:** Commit `feat(P125): the demo picker offers this device's camera`.

### Task 6: Impeccable pass and design note

**Files:**
- Modify: `web/src/demo/DemoCameraPicker.tsx`, `web/src/demo/demo.css`, `web/src/ui/hub/CloudStopBanner.tsx` (copy only), `docs/design/p87-camera-picker.md` (P125 section)

- [ ] **Step 1:** Run the app locally against emulators (`run` skill / project dev command) and open `/demo/cameras` as a guest at 1440x900 and 390x844 in Playwright, with a fake camera (`--use-fake-device-for-media-stream`) and without one.
- [ ] **Step 2:** Invoke `impeccable:impeccable` for the showcase section and own-camera card states (craft within the P87 world), then its critique, then polish and clarify on the section heading/intro and the banner copy. Fix P0/P1 findings.
- [ ] **Step 3:** Update tests whose copy changed; `npx vitest run src/demo src/ui/hub` → PASS.
- [ ] **Step 4:** Add a "P125: Start here and your camera" section to `docs/design/p87-camera-picker.md`: owner decisions (default selection, section placement, 10 + 10), critique scores and what was fixed or kept. Note that P87's "default stays the four home cameras" is superseded.
- [ ] **Step 5:** Commit `design(P125): Impeccable pass on the showcase section and own camera`.

### Task 7: Whole-suite verification

- [ ] **Step 1:** `cd web && npm test` → all pass (record counts). Also `npx tsc -b --noEmit` (or the project's typecheck script) and `npm run lint` → clean.
- [ ] **Step 2:** Local browser check (Playwright, fake camera): pick the own camera, Start, the hub shows a live "Your camera" tile; in a Nano-less profile with cloud-vision consent, the own tile and clip tiles stop independently at 10 frames (lower the limits through `setCapLimits` in the console if needed). Save notes to `docs/evidence/p125/local.md`.
- [ ] **Step 3:** Commit evidence. Hosted verification happens after landing on `master` (deploy from master, check the live bundle), recorded in `docs/evidence/p125/hosted.md` during `/pick done`.
