# P131 — Record all demo takes on the submission build

Status lives in the index (`../README.md`), not here.

## Why

The current master (after P129: new app icon and mark) is the build that is submitted. Every showcase take must show it, so earlier footage is not reused unless it already shows this build.

## Sources

- Spec `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §12 (the three showcases)
- P115's item, design and output (duck clip check, `rubber_duck_demo.mp4`, emulator camera feed); P116 and P117 (dropped, their *Decided* still applies)
- P19's parked branch `P19-demo-video-items-p19-demo-video-md`: `video/capture/`, recorder, capture profiles, preflight

## Decided

- Three takes, in the edit order: 1. "Use your spare phone": the emulator phone joins the hub as a camera, fed `rubber_duck_demo.mp4`, and the rubber-duck rule fires. 2. The cat on the counter, the bark heard on the device that saw it. 3. Dangerous waves alert while calm waves stay quiet under the same rule.
- Recorded on the live hosted build at 1080p with app audio. No real names or emails on screen.
- Reuse P115's output where it shows the submission build; re-record otherwise.
- Raw takes in `video/takes/P131/` (gitignored), each with a timed shot list (key moments) in `video/transcripts/P131.md`.
- Deadline: 2026-11-30 14:00 PT (22:00 UTC).

- **Duck showcase = two modes of the same duck clip, shown side by side** (owner, 2026-11-30). Same clip (`rubber_duck_demo.mp4`), same rule ("Tell me when the rubber duck is on the floor"), same phone-camera setup, two takes:
  1. **Cloud only:** done in P115 (`video/takes/P115/showcase1.mp4` and raw files, shot list `video/transcripts/P115.md`): no Nano, the hub's "Check cameras in the cloud" consent on; the match says "Checked in the cloud". Reuse it as is.
  2. **Hybrid:** Nano ready, the rule's *Double-check in the cloud before acting* on (in the rule editor's Advanced); Nano matches on the laptop first, then the cloud confirms ("Cloud confirmed"). The take must show both steps: the on-device match, then the confirmation.
  Record 2 in the same layout and length as 1 so P132 can line them up: phone joins, rule typed or taken from the live suggestion, saved, fires. In take 2 the live suggestion (P85) works, so take the rule from it if it names the duck, and type the same sentence otherwise.
- **Nano:** ready since 2026-11-30 20:28 UTC in P19's hub profile (`.worktrees/P19/video/.profiles/hub`, about 4 GB model). Open that profile with `--enable-features=OptimizationGuideOnDeviceModel:BypassPerfRequirement/true,PromptAPIForGeminiNano,PromptAPIForGeminiNanoMultimodalInput`; check `LanguageModel.availability()` with image input says `available` before recording take 2.

## Pitfalls (learned in P115, 2026-11-30)

- **Disk space decides Nano.** Chrome needs about 22 GB free on the profile's drive to download Nano and deletes an installed model when space runs low. With 5 GB free, Chrome said "downloading" for 30 minutes and wrote nothing; it also deleted P19's old model. Check `df -h /` (keep 25 GB or more free) before and during filming; the raw takes are large.
- **Don't switch Chrome flags on a profile whose model you need** without checking space first: P115 turning the on-device flags on is what made Chrome discard P19's old model.
- **The Android emulator's camera is unreliable** (v4l2loopback): only `/dev/video0`-`/dev/video9` are listed (`video_nr` must be below 10), the format locks while the emulator holds the device (a resolution change garbles the picture until everything closes), colours come out red/blue-swapped, the frame is cropped to a strip, and the picture breaks when the screen rotates or a second tab asks for the camera. The default `Pixel_9_API_35` image has no Chrome (use `Pixel_9`, Play Store image) and its Chrome first run needs the owner's yes. P115 spent about 30 minutes there. Use the dependable stand-in unless the owner insists: desktop Chrome with `--use-fake-ui-for-media-stream --use-fake-device-for-media-stream --use-file-for-fake-video-capture=<clip>.y4m` (yuv420p y4m, a portrait crop centred on the duck: `crop=810:1080:651:0,scale=540:720`; the first 26 s only, since a hand picks the duck up at about 27 s), plus a CDP `Emulation.setDeviceMetricsOverride` of 411x731 mobile held by a live script. A blurred frame shows at each loop.
- **Chrome session restore:** P19's hub profile reopens its old hub tab with video-file cameras, which runs real checks in the owner's household. Close restored tabs before anything else. An unanswered Sunday 21:52 "Person fallen" alarm sits in that household and cannot be acknowledged from that profile (`Missing or insufficient permissions`): it shows in the hub banner, so deal with it (or film elsewhere) before a hosted take.
- **Film the current build.** Re-check `git log origin/master -1` right before recording, and theme (`localStorage['hearthguard.theme']='light'`); P115's first minutes were in dark theme on a build without P129's mark and had to be thrown away. A vite reload drops the phone's camera back to its Start screen.
- **Recording:** this laptop is X11 with three monitors (HDMI-0 2560x1440+2560+514 primary, DP-4 2560x1600+0+514, DP-2 portrait 1440x2560+5120+0). `--kiosk` with `--window-position` lands on the right monitor for the hub; the phone window needs `wmctrl` fullscreen on DP-2 plus the viewport override. Record each monitor with `ffmpeg -f x11grab` and stop it with SIGINT. The terminal can be raised over the phone window mid-take: raise the phone window with `wmctrl -a`.
- **The phone dims** to "Watching the hallway · tap to wake" about 25 s after Start (the app's idle dim): plan shots around it.
- **Tooling guards:** worktree sessions refuse shell commands that `cd` or `git -C` elsewhere, heredocs and the word `eval`; write scripts with the file tool and call them with plain arguments.

## Open question

Which parts of P115's take can be kept as is?

## Done when

- One clean take of each of the three showcases, on the submission build, readable at 1080p; for the duck showcase, a hybrid take beside P115's cloud-only take, same layout and length.
- `video/transcripts/P131.md` lists the timestamps of each key moment (phone joins, rule saved, rule fires in both duck modes with where it was decided, bark, waves alert, calm stays quiet).

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.
- 2026-11-30: added by `/add` (owner: this is the submission version; re-record all takes). Supersedes P116 and P117 (dropped). Depends on P115, which the owner kept because it is almost done and its output may be reused.
- 2026-11-30: amended (owner, after P115): the duck showcase becomes two takes of the same clip shown side by side: cloud only (P115's take, reused) and hybrid (to record, Nano now ready in P19's hub profile). Pitfalls section added from P115.
- 2026-11-30: done. Takes recorded 20:40-20:49 UTC on master `006c305` (hosted = P129 deploy `e299cf1`, no app code changed since). Duck **hybrid** take on the local dev build (emulators, test account "Sam", P19's Nano profile on localhost): phone joins 0:05-0:11, rule from the live suggestion ("Yellow rubber duck on a tiled floor"), *Double-check in the cloud* ticked, saved 1:31, on-device match 1:47.0 ("Checking in the cloud… · On this laptop"), "Cloud confirmed" 1:49.5, length 2:05 (P115's cloud-only cut: 2:13, fires 1:50). Cat and waves on the **hosted** Try the demo in a fresh profile sharing the Nano model (`--profile-directory=P131Demo`): cat "On this laptop" with the bark audible (`demo_cat_bark` 0:15-0:17), dangerous waves on-device then "Cloud confirmed" (~0:44/0:47), calm waves quiet for 2 min. Shot list `video/transcripts/P131.md`; spec `docs/superpowers/specs/2026-11-30-p131-demo-takes-design.md`; plan `docs/superpowers/plans/2026-11-30-p131-demo-takes.md`. Verified: ffprobe durations (2:05/2:05/2:27/2:10), frames at the fire moments read back, bark audio peak -3.2 dB and silence elsewhere. No app code, so no test suite applies. Final branch review by a fresh reviewer: see the knowledge log.
