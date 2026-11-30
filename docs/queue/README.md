# Hearthguard — Work Queue

**Purpose.** Hearthguard is an entry for the #BuildHybridAI 2026 hackathon (Firebase AI Logic). It is a private home-safety monitor that turns a laptop and phones into cameras and microphones, detects unattended fire, falls, a crying baby, and user-defined events ("cat on the counter → bark"), and alerts or acts on them. It uses on-device Gemini Nano and escalates to cloud Gemini. As of 2026-11-17 only the approved project design exists. This queue takes it to a submitted, winning-quality entry by 2026-11-29: phase A foundations, B the hub sees, C the hub acts and alerts, D ready to win. On 2026-11-21 phase D gained P33-P38 from a Devpost site review (spec §10): voice check-in, spoken alerts, `PREFER_ON_DEVICE` text assistants, generated demo clips, an accuracy report and the judge path. Also on 2026-11-21 it gained P39-P43, a UI/UX redesign driven by four design skills (frontend-design, ui-ux-pro-max, Vercel web-design-guidelines, Impeccable), which the demo video waits for. Still on 2026-11-21 it gained P44-P51, a quota push before Mon 2026-11-23 23:59 PT: a Sprint 3 request, a bigger generated eval set, a cost/quality sweep, a smoke-alarm beep filter, text and voice evals, a judge-session cost model and generated media.

**How this is used.** Run `/pick` in as many terminals as you like, all opened in
the project root. Each one recommends the next item, claims it, creates
`.worktrees/<id>` on its own branch, and starts a brainstorm there. Add, reorder,
defer or amend items with `/superbrainstorming`. Claims live in `.pick/wip.json`,
never in this file.

## What "ready" means

- A hosted web app (Firebase Hosting) with real Firebase AI Logic calls, no mocks. The laptop in Chrome is the hub running on-device Nano. The Pixel 7a is a camera node and alert receiver.
- Unattended fire is detected on-device, confirmed in the cloud, pushed to the phone, sounds the siren, and escalates to a second contact if nobody acknowledges it.
- The custom rule "cat on the kitchen counter → bark" plays on the device that saw it. Baby crying and person fallen work.
- The dashboard shows on-device vs cloud decisions and "frames that left the home".
- A judge with only Chrome can click "Try the demo" (no login) and see every rule fire from bundled clips, until 2026-12-16.
- A public Apache-2.0 GitHub repo with a README, a public YouTube video of 3 minutes or less, and a Devpost submission for Web (Chrome), submitted by 2026-11-29 (deadline 2026-11-30 14:00 PT).

## Read before every session

| Read | Why |
|---|---|
| `docs/superpowers/specs/2026-11-17-hearthguard-design.md` | The approved project design; items cite its § sections |
| This file: "What ready means" through "Settled", and "Closing an item" | Goal, constraints, settled decisions, how to close |
| Your item's file in `items/` | Sources, what is decided, the open question, *Done when* |
| `knowledge-log.md` | History. Grep it for your item's id; do not read it whole |

Then read only what your item's *Sources* name. Do not read the whole `docs/` tree.

## Standing constraints

- Official hackathon rules (summarised in spec §3):
  - Firebase AI Logic is imported and called at runtime.
  - App Check is required (debug token OK).
  - The UI and all submission materials are in English.
  - No production keys, secrets or PII in the repo, the submission form or the testing instructions.
  - No unlicensed third-party media or logos.
  - Commits after the deadline are not evaluated.
- Platform: one TypeScript web app (Vite + React) for Chrome. No native apps.
- No ML outside Firebase AI Logic. Triggers are plain signal processing.
- On-device Nano accepts only single-turn text plus a JPEG/PNG image (about 9k tokens), with JSON output. Audio and multi-frame checks go to the cloud.
- Cost: Blaze with a budget alert; cloud calls are sparse by design and capped per household. The Sprint 2 quota (`fbailogic26vrt-3058`) ended 2026-11-22. The Sprint 3 quota `fb-ailogic26vrt-3323` is free until Sun 2026-11-30 14:00 PT but has no Firebase: Vertex AI only (Veo, Gemini; `docs/firebase.md` "Quota project (Sprint 3, Vertex AI only)"). App-path harness runs are billed on `hearthguard-2026`. The judged app stays on `hearthguard-2026`.
- Develop against the Firebase emulators. Only items with `hosted:firebase` deploy to the shared project.
- Privacy: video leaves the home only for escalated events or rules with a push action.
- Generated assets (owner, 2026-11-22): every AI-generated asset (Veo, Lyria, Gemini image or TTS) from any item goes in `assets/generated/<item id>/`, with a `LICENSES.md` listing each file as "Synthetic (generated)" with its model, date and prompt. Tools may keep working copies elsewhere, but the canonical copy lands there. A timer on the Pi (never the laptop) pulls `master` and uploads that folder to the owner's Google Drive every two hours (`tools/drive-upload/`).

## Settled — do not reopen

- ~~2026-11-17: Fire is the main story, and the video opens with the friend's house; the cat is the second scene. *Reason: real stories score on impact.*~~ Superseded 2026-11-30 (spec §12).
- 2026-11-17: Approach A: one web app, with the laptop hub running Chrome Nano. *Reason: the Pixel 7a cannot run Nano 4; one codebase in 13 days.*
- 2026-11-17: Built-in and custom rules share one engine, and rules carry actions (sound on the detecting device, push, siren, escalate). *Reason: the owner's model.*
- 2026-11-17: Escalation steps: trigger, then on-device check, then cloud confirmation. Audio always goes to the cloud. *Reason: on-device limits and the privacy promise.*
- 2026-11-17: Without Nano, visual checks pause; cloud vision needs consent and runs under a cap. *Reason: keeps the privacy claim true.*
- 2026-11-17: "Unattended" means nobody has been seen in that room for 2 minutes. First alerts go to primary contacts; escalation goes to secondary after 60 s. *Reason: spec §5.2 and §5.4.*
- 2026-11-17: Judges test through anonymous "Try the demo". *Reason: Rules §6 testing access without credentials.*
- 2026-11-17: Fallback hub is the owner's Windows machine. *Reason: if Linux Nano fails by 2026-11-19.*
- 2026-11-30: Full repositioning: a private AI camera for any place you care about; custom rules lead the pitch, home safety is one use; the name and mark stay (mark amended the same day, P129: the owner replaced the lantern with the new app icon, a phone camera under signal arcs). The demo video is three showcases narrated by an AI voice, amended the same day since the owner has no time to record (phone becomes a camera with a rubber-duck rule, dangerous vs calm waves, cat on the counter). *Reason: owner's choice; spec §12.*

## Index

Row order is priority: work top to bottom. Status is one of `todo`; `waiting`
(someone else's turnaround: initiate it, then move on); `deferred` (the owner
said skip it for now); `done` (*Done when* verified, and merged); `dropped`
(wrong premise or obsolete, explained in the item's Log). `deps` must be `done`
before an item can be picked; leave the cell empty when there are none.
`touches` lists the areas an item changes, and the single shared things it
uses while it runs (`bench:heltec`, `hosted:supabase`), so parallel sessions
avoid overlapping work; leave it empty for items that change no code. `phase` is a
short label for grouping.

| id | title | status | deps | touches | phase |
|---|---|---|---|---|---|
| P01 | [Firebase project setup](items/P01-firebase-project-setup.md) | done |  | firebase/, hosted:firebase | A |
| P02 | [On-device Nano spike (go/no-go)](items/P02-on-device-nano-spike-go-no-go.md) | done | P01 | spikes/nano | A |
| P03 | [App shell and deploy](items/P03-app-shell-and-deploy.md) | done | P01 | web/, firestore.rules, hosted:firebase | A |
| P04 | [Demo footage and sounds](items/P04-demo-footage-and-sounds.md) | done |  | assets/ | A |
| P05 | [Rules and events model](items/P05-rules-and-events-model.md) | done | P03 | web/src/rules, firestore.rules | B |
| P06 | [Cloud verifier and audio rules](items/P06-cloud-verifier-and-audio-rules.md) | done | P02, P05 | web/src/inference/cloud, tools/harness | C |
| P07 | [Sources and triggers](items/P07-sources-and-triggers.md) | done | P03 | web/src/sources, web/src/triggers | B |
| P08 | [On-device router and hybrid loop](items/P08-on-device-router-and-hybrid-loop.md) | done | P02, P05, P06, P07 | web/src/inference/router | B |
| P09 | [Hub dashboard](items/P09-hub-dashboard.md) | done | P05, P07 | web/src/ui/hub | B |
| P22 | [Wire the router into the hub](items/P22-wire-the-router-into-the-hub.md) | done | P08, P09 | web/src/ui/hub | B |
| P23 | [Tile shows the fire verdict the router decided](items/P23-tile-shows-the-fire-verdict-the-router-d.md) | done |  | web/src/ui/hub, web/src/inference/router | B |
| P10 | [Push alerts and alerts view](items/P10-push-alerts-and-alerts-view.md) | done | P05 | functions/, web/src/ui/alerts, firestore.rules, hosted:firebase | C |
| P24 | [Hub uploads event snapshots](items/P24-hub-uploads-event-snapshots.md) | done | P10, P22 | web/src/inference/router, web/src/alerts | C |
| P21 | [Sign-in return and shell polish](items/P21-sign-in-return-and-shell-polish.md) | done |  | web/src/auth, web/src/ui/shell | C |
| P11 | [Phone camera node](items/P11-phone-camera-node.md) | done | P07 | web/src/ui/node, web/src/sources/webrtc | C |
| P27 | [Phone node on home Wi-Fi: TURN fallback and ICE-failure hint](items/P27-phone-node-on-home-wi-fi-turn-fallback.md) | done | P11 | web/src/sources/webrtc, web/src/ui/node, functions/, hosted:firebase | C |
| P25 | [Fire verdict flips to "people present" mid-clip](items/P25-fire-verdict-flips-to-people-present-mid.md) | done |  | web/src/rules, web/src/inference/router | C |
| P12 | [Rule actions and sounds](items/P12-rule-actions-and-sounds.md) | done | P08, P11 | web/src/actions, web/src/sources/webrtc | C |
| P13 | [Escalation and second contact](items/P13-escalation-and-second-contact.md) | done | P10 | functions/, web/src/household, firestore.rules, hosted:firebase | C |
| P29 | [index.html no-cache on Hosting](items/P29-index-html-no-cache-on-hosting.md) | done |  | firebase.json, hosted:firebase | D |
| P71 | [Stream URL sources (RTSP, RTMP, HLS, more)](items/P71-stream-url-sources-rtsp-rtmp-hls-more.md) | done |  | web/src/sources, web/src/ui/hub, tools/go2rtc | D |
| P72 | [Bounding-box overlay (YOLO-like, Gemini-detected)](items/P72-bounding-box-overlay-yolo-like-gemini.md) | done |  | web/src/inference/cloud, web/src/inference/router, web/src/ui/hub | D |
| P73 | [Tighten go2rtc's API origin](items/P73-tighten-go2rtc-s-api-origin.md) | done |  | tools/go2rtc, web/src/sources | D |
| P74 | [Boxes in event snapshots and alerts](items/P74-boxes-in-event-snapshots-and-alerts.md) | done |  | web/src/inference/router, web/src/ui/alerts, firestore.rules, hosted:firebase | D |
| P75 | [P72 review minors](items/P75-p72-review-minors.md) | done |  | web/src/ui/hub, web/src/inference/cloud, web/src/inference/router, tools/harness, web/src/ui/alerts, web/src/rules, firestore.rules, hosted:firebase | D |
| P76 | [P75 review minors](items/P76-p75-review-minors.md) | done |  | web/src/inference/router, web/src/ui/hub, web/src/ui/alerts, firestore.rules, tools/harness | D |
| P14 | [Try-the-demo household](items/P14-try-the-demo-household.md) | done | P04, P06, P08 | web/src/demo, assets/, hosted:firebase | D |
| P26 | [Escalation clip upload](items/P26-escalation-clip-upload.md) | done |  | web/src/inference/router, storage.rules, hosted:firebase | D |
| P15 | [Rules editor and design polish](items/P15-rules-editor-and-design-polish.md) | done | P09, P12 | web/src/ui | D |
| P16 | [Extra built-in rules (stretch)](items/P16-extra-built-in-rules-stretch.md) | done | P06, P08 | web/src/rules/builtins, web/src/inference/cloud | D |
| P28 | [Recheck the phone's direct LAN path (Android local-network access)](items/P28-recheck-the-phone-s-direct-lan-path-andr.md) | done | P27 | web/src/ui/node, web/src/sources/webrtc | D |
| P33 | [Generate missing demo clips on the quota](items/P33-generate-missing-demo-clips-on-the-quota.md) | done |  | tools/clipgen, assets/generated | D |
| P32 | [Cloud tuning on the quota project](items/P32-cloud-tuning-on-the-quota-project.md) | done |  | tools/harness, web/src/inference/cloud, remoteconfig.template.json, bench:harness-chrome, hosted:quota | D |
| P44 | [Request Sprint 3 quota](items/P44-request-sprint-3-quota.md) | done |  |  | D |
| P56 | [Better digest and Ask answers when Nano runs them](items/P56-better-digest-and-ask-answers-when-nano.md) | done |  | web/src/inference/text, web/src/ui/hub/digest | D |
| P45 | [Grow the eval set (generated hard cases)](items/P45-grow-the-eval-set-generated-hard-cases.md) | done |  | tools/clipgen, tools/harness/clips | D |
| P53 | [Custom-rule eval beyond the home (generated on the Pi)](items/P53-custom-rule-eval-beyond-the-home-generated.md) | done |  | tools/clipgen, tools/harness/src, tools/harness/clips | D |
| P70 | [Live outdoor footage eval (recorded on the Pi, labelled on the quota)](items/P70-live-outdoor-footage-eval-recorded-on-th.md) | done |  | tools/livecap, tools/harness/liveclips, hosted:quota | D |
| P77 | [Custom audio rules reach the cloud on steady ambient sound](items/P77-custom-audio-rules-reach-the-cloud-on-ste.md) | done | P70 | web/src/triggers, web/src/inference/router, tools/harness/src | D |
| P69 | [Custom audio rules over-fire on forest sound](items/P69-custom-audio-rules-over-fire-on-forest-sou.md) | done |  | web/src/inference/cloud, tools/harness/src, bench:harness-chrome | D |
| P46 | [Cost/quality sweep round 2](items/P46-cost-quality-sweep-round-2.md) | done |  | tools/harness/src, web/src/inference/cloud, remoteconfig.template.json, bench:harness-chrome | D |
| P47 | [Beep-pattern pre-filter for smoke alarms](items/P47-beep-pattern-pre-filter-for-smoke-alarms.md) | done |  | web/src/triggers | D |
| P55 | [Audio clip window 2 s before + 3 s after the trigger](items/P55-audio-clip-window-2-s-before-3-s-after-t.md) | done | P47 | web/src/triggers, web/src/inference/router | D |
| P57 | [Audio cloud check respects cooldown](items/P57-audio-cloud-check-respects-cooldown.md) | done | P55 | web/src/inference/router | D |
| P58 | [Clear messages at the cloud cap and when paused](items/P58-clear-messages-at-the-cloud-cap-and-when.md) | done | P50 | web/src/inference/router, web/src/ui/hub | D |
| P63 | [Own badge label for a capped or paused fire check](items/P63-own-badge-label-for-a-capped-or-paused.md) | done | P58 | web/src/ui/hub | D |
| P62 | [Timeline names why the cloud was skipped](items/P62-timeline-names-why-the-cloud-was-skipped.md) | done | P58 | web/src/rules, web/src/inference/router, web/src/ui/hub, firestore.rules, hosted:firebase | D |
| P68 | [Fail-open write hardening (P62 minors)](items/P68-fail-open-write-hardening-p62-minors.md) | done | P62 | web/src/rules, web/src/inference/router, web/src/ui/hub, firestore.rules, hosted:firebase | D |
| P66 | [Decisions table says why the cloud was skipped](items/P66-decisions-table-says-why-the-cloud-was.md) | done | P63 | web/src/ui/hub | D |
| P48 | [Text assistants eval (digest, Ask, rule writer)](items/P48-text-assistants-eval-digest-ask-rule-wri.md) | done |  | web/src/inference/text, tools/texteval | D |
| P49 | [Voice eval: TTS and check-in classifier](items/P49-voice-eval-tts-and-check-in-classifier.md) | done | P34 | web/src/checkin, web/src/voice | D |
| P50 | [Judge-session cost model and caps](items/P50-judge-session-cost-model-and-caps.md) | done |  | docs/evidence, hosted:quota | D |
| P51 | [Generated media for the video and UI](items/P51-generated-media-for-the-video-and-ui.md) | done |  | tools/mediagen, assets/generated | D |
| P34 | [Fall voice check-in (Live API)](items/P34-fall-voice-check-in-live-api.md) | done |  | web/src/checkin, web/src/inference/router, functions/, hosted:firebase | D |
| P35 | [Spoken alerts and speak action (TTS)](items/P35-spoken-alerts-and-speak-action-tts.md) | done |  | web/src/actions, web/src/voice | D |
| P36 | [Away digest and Ask-your-home (PREFER_ON_DEVICE)](items/P36-away-digest-and-ask-your-home-prefer-on.md) | done |  | web/src/ui/hub/digest, web/src/inference/text | D |
| P37 | [Plain-English rule writer](items/P37-plain-english-rule-writer.md) | done | P36 | web/src/ui/hub/rules, web/src/inference/text | D |
| P39 | [Design direction and UI skills](items/P39-design-direction-and-ui-skills.md) | done |  | .claude/skills, docs/design | D |
| P40 | [Visual system v2 and first screen](items/P40-visual-system-v2-and-first-screen.md) | done | P39 | web/src/styles.css, web/src/ui/shell, web/public | D |
| P41 | [Hub redesign ("night watch")](items/P41-hub-redesign-night-watch.md) | done | P40 | web/src/ui/hub | D |
| P42 | [Phone screens redesign](items/P42-phone-screens-redesign.md) | done | P40 | web/src/ui/node, web/src/ui/alerts, web/src/ui/household | D |
| P52 | [Say when escalation reached nobody](items/P52-say-when-escalation-reached-nobody.md) | done |  | functions/, web/src/ui/alerts, hosted:firebase | D |
| P59 | [Digest says when escalation reached nobody](items/P59-digest-says-when-escalation-reached-nobody.md) | done | P52 | web/src/inference/text | D |
| P61 | [Say when the first alert reached no phone](items/P61-say-when-the-first-alert-reached-no-phone.md) | done | P52 | functions/, web/src/ui/alerts, web/src/ui/hub, firestore.rules, hosted:firebase | D |
| P60 | [Per-recipient escalation outcome](items/P60-per-recipient-escalation-outcome.md) | done | P52 | functions/, web/src/ui/alerts, hosted:firebase | D |
| P64 | [Escalation recipients: cap and name order](items/P64-escalation-recipients-cap-and-name-order.md) | done | P60 | functions/, firestore.rules, web/src/ui/alerts, hosted:firebase | D |
| P65 | [Digest says which backups were reached](items/P65-digest-says-which-backups-were-reached.md) | done | P60 | web/src/inference/text | D |
| P67 | [Text-eval case for partial reach](items/P67-text-eval-case-for-partial-reach.md) | done | P65 | tools/texteval, web/src/inference/text | D |
| P54 | [Phone sign-in when Chrome holds another Google account](items/P54-phone-sign-in-when-chrome-holds-another.md) | done |  | web/src/auth, web/src/ui/hub, functions/, hosted:firebase | D |
| P43 | [Design audit and polish pass](items/P43-design-audit-and-polish-pass.md) | done | P41, P42 | web/src/ui, web/src/styles.css, hosted:firebase | D |
| P78 | [UX/UI review, one screen at a time (close all issues before the demo)](items/P78-ux-ui-review-one-screen-at-a-time.md) | done |  | web/src/ui, web/src/styles.css | D |
| P79 | [Fall is not starved by a busy fire camera](items/P79-fall-is-not-starved-by-a-busy-fire-came.md) | done |  | web/src/inference/router, hosted:firebase | D |
| P80 | [Details panel does not call spacing a cloud limit](items/P80-details-panel-does-not-call-spacing-a-cl.md) | done |  | web/src/ui/hub, web/src/inference/router | D |
| P81 | [Guest hub skips phone-pairing servers](items/P81-guest-hub-skips-phone-pairing-servers.md) | done |  | web/src/sources/webrtc, web/src/ui/hub | D |
| P94 | [On-device requests say English](items/P94-on-device-requests-say-english.md) | done |  | web/src/inference/text, web/src/inference/router, hosted:firebase | D |
| P95 | [Guest hub spoken alerts fail (TTS 403)](items/P95-guest-hub-spoken-alerts-fail-tts-403.md) | done |  | web/src/voice, hosted:firebase | D |
| P38 | [Judge-path tour and fresh-profile check](items/P38-judge-path-tour-and-fresh-profile-check.md) | done | P14 | web/src/demo, web/src/ui/shell, hosted:firebase | D |
| P30 | [WebRTC relay hardening](items/P30-webrtc-relay-hardening.md) | done | P27 | web/src/sources/webrtc, tools/turn | D |
| P31 | [Stove-left-on built-in (stretch)](items/P31-stove-left-on-built-in-stretch.md) | done | P16 | web/src/rules, web/src/inference/router, tools/harness | D |
| P17 | [RTSP cameras via go2rtc (stretch)](items/P17-rtsp-cameras-via-go2rtc-stretch.md) | done | P07 | tools/go2rtc, web/src/sources/rtsp | D |
| P18 | [README, license and architecture](items/P18-readme-license-and-architecture.md) | done | P14, P32 | README.md, docs/architecture | D |
| P120 | [P110 review minors](items/P120-p110-review-minors.md) | deferred |  | web/src/ui/hub | D |
| P83 | [Hub as a conversation (variant D)](items/P83-hub-as-a-conversation-variant-d.md) | deferred |  | web/src/ui/hub, web/src/ui/shell, web/src/styles.css | D |
| P85 | [Live example in the rule box](items/P85-live-example-in-the-rule-box.md) | done |  | web/src/ui/hub/rules, web/src/inference/router | D |
| P86 | [Stream URLs play for every user (hosted relay)](items/P86-stream-urls-play-for-every-user-hosted.md) | done |  | web/src/sources, tools/go2rtc, hosted:firebase | D |
| P88 | [Critique and redesign of the new-rule flow (Impeccable)](items/P88-critique-and-redesign-of-the-new-rule-fl.md) | done |  | web/src/ui/hub/rules | D |
| P89 | [Logo goes to this device's home screen](items/P89-logo-goes-to-this-device-s-home-screen.md) | done |  | web/src/ui/shell, web/src/modes.ts | D |
| P90 | [Dark mode and light mode themes, app-wide (Impeccable)](items/P90-dark-mode-and-light-mode-themes-impecca.md) | done |  | web/src/styles.css, web/src/ui, web/src/ui/shell | D |
| P91 | [Camera card: ready badge and rule chips (Impeccable)](items/P91-camera-card-ready-badge-and-rule-chips.md) | done |  | web/src/ui/hub | D |
| P97 | [Hub header fits a phone (no sideways scroll)](items/P97-hub-header-fits-a-phone-no-sideways-scr.md) | done |  | web/src/ui/hub | D |
| P99 | [Verdict line keeps a match while its rule cools](items/P99-verdict-line-keeps-a-match-while-its-r.md) | done |  | web/src/ui/hub, web/src/inference/router | D |
| P100 | [Keyboard path to answer an alarm](items/P100-keyboard-path-to-answer-an-alarm.md) | done |  | web/src/ui/hub | D |
| P103 | [Verdict line leads with an open warning alert, like the badge](items/P103-verdict-line-leads-with-an-open-warning.md) | done |  | web/src/ui/hub | D |
| P105 | [Cooldown chooser in the new-rule Advanced fold (Impeccable)](items/P105-cooldown-chooser-in-the-new-rule-advanc.md) | done |  | web/src/ui/hub/rules, web/src/rules | D |
| P114 | [Reposition for any place you care about (Impeccable)](items/P114-reposition-for-any-place-you-care-about.md) | done |  | PRODUCT.md, docs/design, web/src/ui/shell, web/src/demo, hosted:firebase | D |
| P121 | [Rule writer understands places beyond home](items/P121-rule-writer-understands-places-beyond-h.md) | done |  | web/src/inference/text, hosted:firebase | D |
| P125 | [Demo hub offers the hub's own camera (Impeccable)](items/P125-demo-hub-offers-the-hubs-own-camera.md) | done |  | web/src/demo, web/src/sources, hosted:firebase | D |
| P130 | [Last check against the Devpost pages](items/P130-last-check-against-the-devpost-pages.md) | deferred |  | docs/evidence | D |
| P115 | [Capture: phone becomes a camera, rubber-duck rule](items/P115-capture-phone-becomes-a-camera-rubber-d.md) | todo | P114 | video/, bench:screen-capture | D |
| P131 | [Record all demo takes on the submission build](items/P131-record-all-demo-takes-on-the-submission.md) | todo | P115 | video/, bench:screen-capture | D |
| P132 | [Edit the professional technical demo video](items/P132-edit-the-professional-technical-demo-vi.md) | todo | P131 | video/ | D |
| P116 | [Capture: dangerous waves alert, calm waves quiet](items/P116-capture-dangerous-waves-alert-calm-wave.md) | dropped | P114 | video/, bench:screen-capture | D |
| P117 | [Capture: cat on the counter, bark where it was seen](items/P117-capture-cat-on-the-counter-bark-where-i.md) | dropped | P114 | video/, bench:screen-capture | D |
| P106 | [Cooldown countdown under each fired rule (Impeccable)](items/P106-cooldown-countdown-under-each-fired-rule.md) | done |  | web/src/ui/hub | D |
| P110 | [Hub band and tile colour agree with the card on a pending alarm](items/P110-hub-band-and-tile-colour-agree-with-the.md) | done |  | web/src/ui/hub | D |
| P111 | [Alerts by email (Impeccable)](items/P111-alerts-by-email-impeccable.md) | done |  | functions/, web/src/ui/household, web/src/household, firestore.rules, hosted:firebase | D |
| P128 | [New app icon from appIcon.png](items/P128-new-app-icon-from-appicon-png.md) | done |  | web/public, web/index.html, assets/generated | D |
| P129 | [In-app mark becomes the new app icon (Impeccable)](items/P129-in-app-mark-becomes-the-new-app-icon-im.md) | done |  | web/src/ui/shell, web/src/ui/node, docs/design, PRODUCT.md | D |
| P113 | [Turn a rule off for a while from its chip (Impeccable)](items/P113-turn-a-rule-off-for-a-while-from-its-chi.md) | todo | P106 | web/src/rules, web/src/inference/router, web/src/ui/hub, firestore.rules, hosted:firebase | D |
| P118 | [Send a test email (Impeccable)](items/P118-send-a-test-email-impeccable.md) | done |  | functions/, web/src/ui/household, hosted:firebase | D |
| P119 | [Switch off state meets 3:1 contrast (Impeccable)](items/P119-switch-off-state-meets-3-1-contrast-impe.md) | done |  | web/src/styles.css | D |
| P92 | [Classroom demo camera never fires](items/P92-classroom-demo-camera-never-fires.md) | done |  | web/src/demo, tools/clipgen, hosted:firebase | D |
| P101 | [On-device check failures with many demo cameras](items/P101-on-device-check-failures-with-many-demo.md) | done |  | web/src/inference/router | D |
| P96 | [P18 review minors (README and architecture wording)](items/P96-p18-review-minors-readme-and-architect.md) | done |  | README.md, docs/architecture | D |
| P19 | [Demo video](items/P19-demo-video.md) | dropped | P13, P14, P15, P34, P43, P78, P114, P115, P116, P117 | video/ | D |
| P20 | [Devpost submission](items/P20-devpost-submission.md) | todo | P18, P132 |  | D |
| P82 | [Demo follow-ups: expired notice, resume test, dev Range](items/P82-demo-follow-ups-expired-notice-resume-te.md) | done |  | web/src/demo, functions/ | D |
| P84 | [Many long demo clips per scenario, with a shuffle button](items/P84-many-long-demo-clips-per-scenario-with.md) | done |  | tools/clipgen, tools/drive-upload, web/src/demo, hosted:quota | D |
| P87 | [Demo camera picker (3×3 scenario grid) and autoplaying shuffle cards](items/P87-demo-camera-picker-3x3-scenario-grid-an.md) | done | P84 | web/src/demo, web/src/ui/shell, web/src/ui/hub | D |
| P93 | [P87 review minors](items/P93-p87-review-minors.md) | done |  | web/src/demo, web/src/ui/hub | D |
| P102 | [P38 review minors](items/P102-p38-review-minors.md) | done |  | web/src/demo | D |
| P104 | [P82 review minors](items/P104-p82-review-minors.md) | done |  | web/src/demo, web/src/auth, web/vite | D |
| P107 | [P100 review minors](items/P107-p100-review-minors.md) | done |  | web/src/ui/hub | D |
| P108 | [Fix stale p53 prompt tests](items/P108-fix-stale-p53-prompt-tests.md) | done |  | tools/clipgen | D |
| P109 | [P98 review minors](items/P109-p98-review-minors.md) | done |  | tools/clipgen, tools/mediagen, tools/voiceeval | D |
| P112 | [P105 review minors](items/P112-p105-review-minors.md) | done |  | web/src/ui/hub/rules, web/src/rules | D |
| P122 | [P114 review minors](items/P122-p114-review-minors.md) | deferred |  | web/src/ui/hub, web/src/ui/node, README.md | D |
| P123 | [P119 review minors](items/P123-p119-review-minors.md) | deferred |  | web/src/styles.css, web/src/ui/hub/rules | D |
| P124 | [P121 review minors](items/P124-p121-review-minors.md) | deferred |  | tools/texteval, web/src/ui/hub/rules | D |
| P126 | [P118 review minors](items/P126-p118-review-minors.md) | deferred |  | functions/, web/src/household, web/src/ui/household | D |
| P127 | [P112 review minors](items/P127-p112-review-minors.md) | todo |  | web/src/ui/hub/rules, web/src/rules, web/src/styles.css | D |
| P98 | [clipgen and voiceeval TTS on gemini-3.8-flash-lite-tts](items/P98-clipgen-and-voiceeval-tts-on-gemini-3-8.md) | done |  | tools/clipgen, tools/voiceeval, hosted:quota | D |

## Closing an item

An item is finished when it has produced a verified result, not a discussion.
Run `/pick done <id>` in the item's worktree. It walks these steps:

1. **Verify *Done when*** with real evidence: commands actually run, output
   actually read. If it is not met, the item stays in progress.
2. **Log the outcome** in the item file's *Log*: what changed, exact test
   results, spec and plan paths.
3. **Add a dated entry to `knowledge-log.md`**: what changed, blockers, next
   recommended step, decisions the owner still owes.
4. **Set the row's status to `done`** in the item's branch, so it reaches the
   default branch together with the code.
5. **Queue new work** found along the way with `/superbrainstorming`.
6. **Finish the branch** (merge or PR), then release the claim.

If the item turned out to be wrong (wrong premise, already fixed, obsolete), say
so in its Log and set it to `dropped`, or to `done` with the explanation. Never
tick it quietly.

## Parked

- Native Android or iOS apps: no Nano-capable device is available, so they could not be hybrid.
- Recording / NVR and 24/7 cloud streaming: against the privacy design.
- Emergency-services dispatch or professional monitoring: out of scope and a liability.
- Multiple households per user.
