# P125: the demo offers the guest's own camera (design)

Item: `docs/queue/items/P125-demo-hub-offers-the-hubs-own-camera.md`. Status: draft for owner approval.

## Chain instructions

- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of `superpowers:writing-plans`.
- When the chain reaches `superpowers:finishing-a-development-branch`, run `/pick done P125` first.
- Deploy to hosting only from `master` after the branch lands, then check the live bundle (P118 also deploys `hosted:firebase`).

## Intent

"Try the demo" seeds only bundled clip cameras. A judge or first-time visitor whose device has a camera should be able to add it on the first demo screen and watch their own room checked live next to the clips. This shows the product is real, not a video player. It must work on any device, phones included. Where Nano is missing, their camera's frames are checked in the cloud, under a small budget.

## Goals

- One **"Your camera"** section in the demo camera picker (`/demo/cameras`), shown only when the device has a camera.
- Picking it and starting adds a live camera tile to the demo hub, checked on-device where Nano runs, otherwise by the existing cloud-vision path.
- Works on laptops and phones.
- Guest (demo) households get a daily cloud-vision budget of **10 frames for the clip cameras and 10 for their own camera**, per browser (owner, 2026-11-30).

## Non-goals

- No new rules for the own camera. The built-ins that watch every camera (`sources: "all"`: unattended fire, fire attended, person fallen) cover it, and the hub's plain-English rule writer can add a custom rule. A preset rule is not part of this item.
- No microphone from the own camera (video only); audio rules stay on the clip mics.
- No change to signed-in households' caps (300 frames / 800 calls a day stay).
- No change to the hub's general "Add a camera" panel.

## Anti-goals

- Any trace of the section on a device with no camera: no empty row, no disabled card, no "no camera found" message.
- A camera permission prompt before the guest picks the card (opening the picker must not prompt).
- Frames leaving the device without the existing cloud-vision consent.
- Unticking the card in "Change cameras" leaving the camera running.

## Constraints

- English UI; Firebase AI Logic is the only ML; App Check stays as is.
- Privacy promise: in no-Nano mode, frames go to the cloud only under the existing cloud-vision consent (`HubRouter.Consent`, also shown in the demo checklist).
- Design world and rules from `docs/design/p87-camera-picker.md` (Lamplight, Operate mode, no new tokens, transform/opacity motion only, 44 px targets).
- `applyDemoSelection` keeps its P93 serialisation and its rule that cameras the guest added themselves are never touched.

## Approaches considered

1. **The own camera joins the demo selection (picked by the owner).** A fixed id `demo-own-camera` is ticked and unticked like the clip cards; Start adds it, untick removes it, "Change cameras" shows it ticked. Reuses the `local` source kind and the demo seeding. More seeding code than the others.
2. Card opens the hub's "Add a camera" panel prefilled. Least code, but it sits outside the picker: "Change cameras" can neither show nor remove it, and the guest fills a form.
3. A plain guest camera with a random id. Needs its own bookkeeping, and collides with the seeding's "never touch guest cameras" rule.

## Design

### Detecting the camera (no prompt)

On picker load, call `navigator.mediaDevices.enumerateDevices()` once and look for any `videoinput`. Browsers list inputs before permission, without labels, so this does not prompt. No `mediaDevices` or no `videoinput`, or the call fails: the section is not rendered at all. Inject the enumerate function through the picker's props for tests, like `apply`/`current`.

### The section

**Lead section (owner, 2026-11-30).** The picker opens with one section above the existing groups that holds the demo's showcase: the own camera card (when a camera exists), then **Dangerous waves** and **Calm waves** (the contrast pair, as today) and **Cat on the counter**. These three clip cameras move out of "Science & outdoors" and "At home" into this section, and they are the new **default selection** for a new demo, "Restart the demo" and `seedDemo` (`DEFAULT_DEMO_SELECTION = demo-waves, demo-waves-calm, demo-counter`, replacing P87's four home cameras). It matches the video's three showcases (spec §12). The section's heading and intro copy go through Impeccable (a working title: "Start here"). On a device with no camera the section still shows, with the three clip cards only.

The own camera is one card in that section, in the same card language as the clips in the same card language as the clips (toggle `button`, `aria-pressed`, lamplight selection, check). Instead of a clip it shows:

- unpicked: a line-art camera in lamplight (in the spirit of `SoundArt`), title "This device's camera", rule line "Your room, checked live by the same rules", tag "On-device" (teal) when Nano is available here, "Cloud-checked · 10 frames today" (blue) when not. The Nano check reuses the hub's existing availability probe; if that probe is not cheap to call from the picker, the tag reads "On-device, or cloud-checked" (builder's call).
- picked and permission granted: the card's poster shows the **live preview** (muted `video` from the stream; under reduced motion the stream still shows, as it is the camera, not decoration).
- asking: "Allow camera access in the browser prompt" while the prompt is open.
- denied or failed: the card unticks itself and shows one short line ("Camera access was blocked. Allow it in the site settings to use your camera."). It stays available to retry.

Not selected by default, even though its section leads (selecting it is what asks for permission). It counts toward "Start with N cameras" and the above-6 busy note. "Select all" does not tick it (it would prompt); "Clear" unticks it.

Exact copy, layout, the phone layout and the states go through Impeccable (shape/craft on this section, then critique and polish), within the P87 world.

### Permission and which camera

Ticking calls `getUserMedia({ video: { facingMode: "environment" } })` (falls back to `{ video: true }`), so phones get the back camera and laptops their only camera. The `deviceId` of the granted track is kept for Start. The preview stream is stopped when the picker leaves (the hub opens its own stream from the binding).

### Seeding

- `demo-own-camera` is a reserved id handled by `applyDemoSelection`, not a catalog `DemoSource` (it has no clips, scenario or rule group). It is not a "guest source" for `ruleSources` purposes and must not be deleted as a retired demo id.
- Start passes the picked ids plus, when ticked, the own camera with its `deviceId`. The seed writes the source doc `{ id: "demo-own-camera", name: "Your camera", room: "Your room", kind: "local", modalities: ["video"] }` and saves the local binding `{ videoDeviceId }` with `saveBinding` (this browser only, as for any local camera). If the source exists already, only the binding is refreshed.
- Unticked: the source doc is deleted and its binding cleared.
- `currentDemoSelection` includes `demo-own-camera` when its doc exists, so "Change cameras" opens with it ticked. If the doc exists but this browser has no binding, the hub shows it as unavailable (existing `UnavailableSource`), and the picker shows it ticked; re-ticking re-binds (builder's call on the smallest path).
- Firestore rules: a guest may already write `kind: "local"` sources; confirm the fixed id passes, change nothing otherwise.

### The 10 + 10 guest cap

- `CloudCaps.tryVisionFrame(sourceId, at)` already gets the source id. For a guest household, frames count in two daily buckets per browser: `own` (`demo-own-camera`) and `clips` (every other source). A bucket at its limit refuses frames for its cameras only; the other keeps going. Calls still count toward the daily call cap.
- Limits: Remote Config `cloud_guest_clip_frames` and `cloud_guest_own_frames`, code defaults 10 and 10, loaded with the existing cap limits (`setCapLimits`). Signed-in households are unchanged.
- The hub learns it is a guest household as it does today (`household.anonymous`); the builder chooses how it reaches `CloudCaps` (a mode on the caps object is the obvious path).
- When one bucket runs out (usually the clips first), the stop is per camera (my call; the owner was asked and gave no preference): `visionStop` takes the source id, so only that bucket's tiles show the cap badge and the decision log records the existing "daily cloud cap" reason for them. `CloudStopBanner` names which budget ran out ("Demo clips used today's 10 cloud frames. Your camera keeps going.", final words by Impeccable clarify), and the hub-wide wording when both are out.
- Storage (my call): the guest buckets live in their own localStorage key, beside `hearthguard.cloudCaps`. Guest frames do not count toward the signed-in 300-frame counter, and a guest frame is not checked against it, so an owner's use earlier that day never blocks a judge and a judge never uses up the owner's frames. Guest calls still count toward the shared daily call cap.
- Binding before apply (my call): the picker saves the own camera's binding before calling `applyDemoSelection`, because a pick with the same ids joins the running apply (P93) and would skip a binding refresh.
- Reopening "Change cameras" with the own camera ticked starts its preview only if `navigator.permissions` says camera is already `granted`; otherwise the card shows its line art, so opening the picker never prompts.
- Only cloud-vision frames (no-Nano mode) count. Cloud confirmations of on-device detections keep the existing call cap (builder's call made in this design).

### Tests

- Catalog: `DEFAULT_DEMO_SELECTION` is waves, calm waves and cat; the lead section lists them first.
- Picker: no `videoinput` → no own-camera text, heading or card; a `videoinput` → the section renders, unticked, with no `getUserMedia` call on load; ticking calls `getUserMedia`; denial unticks with the message; Start passes the own camera with its device id.
- Seed: own camera picked → local source doc + binding; unpicked → doc deleted, binding cleared; clip cameras unaffected; `currentDemoSelection` includes it.
- Caps: guest buckets stop at 10 each independently; a signed-in household still uses the daily frame cap; Remote Config overrides apply.
- `cd web && npm test` passes.

## Done when (from the item)

- A demo guest on a device with a camera adds it from the picker and it runs as a live tile in the demo hub (on-device with Nano, cloud-checked under the 10-frame budget without).
- On a device without a camera nothing about it shows.
- Unit tests cover both cases.
- Impeccable critique and polish pass recorded in `docs/design/p87-camera-picker.md` (or a P125 note beside it).
- `cd web && npm test` passes.
- Verified on the hosted app (laptop with Nano; a phone or a Nano-less Chrome for the cloud path), after landing on `master`.

## Left to the builder

- How the guest mode reaches `CloudCaps`; how the picker learns Nano availability (or the fallback tag).
- The smallest correct handling of a doc that exists without a local binding.
- Impeccable decides the final copy, card art and phone layout within the P87 world.
