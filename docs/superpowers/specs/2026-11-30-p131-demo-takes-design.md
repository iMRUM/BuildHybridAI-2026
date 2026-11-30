# P131: Record the demo takes on the submission build (design)

Item: `docs/queue/items/P131-record-all-demo-takes-on-the-submission.md`. Deadline 2026-11-30 22:00 UTC.

## Intent

The demo video (P132) is three showcases narrated by an AI voice. This item records the raw takes, on the build that is submitted (master after P129), so P132 can cut them. The duck showcase is two takes side by side: cloud only (P115, reused) and hybrid (Nano on the laptop first, then the cloud confirms).

## Goals / non-goals

- Goals: a hybrid duck take matching P115's layout and length; one cat-on-the-counter take with the bark audible; one waves take where dangerous waves alert and calm waves stay quiet. Timed shot list in `video/transcripts/P131.md`.
- Non-goals: editing, narration, music (P132). No app code changes.
- Anti-goals: real names or emails on screen; footage of an older build; touching the owner's real household (the restored hub tab, the open "Person fallen" alarm).

## Approaches

1. **Duck locally, cat and waves on the hosted Try the demo (chosen).** The duck take repeats P115's setup (local dev build of master against the emulators, test account "Sam", desktop Chrome with a fake camera as the phone), only with Nano on and the rule's *Double-check in the cloud before acting*. Same code, same layout, so the two duck takes line up; no real account on screen. Cat and waves come from the hosted "Try the demo" showcase (anonymous, bundled clips, already seeded with the cat bark rule and the wave pair), so they are the real hosted build.
2. Everything hosted: the duck take would need a signed-in household on the hosted app and a phone joining it, which means a real account (name or email risk) and P19's profile with the open alarm. More setup than the time left allows, and it would not match P115's take.
3. Everything local: simpler, but the item asks for the hosted build where it is practical, and the demo showcase is exactly what judges will click.

## Decided (from the item)

- 1080p, app audio. Raw takes in `video/takes/P131/` (gitignored).
- Hybrid duck: P19's hub profile (Nano ready), flags `OptimizationGuideOnDeviceModel:BypassPerfRequirement/true,PromptAPIForGeminiNano,PromptAPIForGeminiNanoMultimodalInput`; check `LanguageModel.availability()` with image input is `available` first. Close restored tabs first. Light theme. Rule taken from the live suggestion if it names the duck, else typed: "Tell me when the rubber duck is on the floor". The take shows the on-device match, then "Cloud confirmed".
- Phone stand-in as P115: `--use-file-for-fake-video-capture` with the 26 s portrait y4m crop of `rubber_duck_demo.mp4`, CDP 411x731 mobile viewport, `wmctrl` fullscreen on DP-2.

## Builder's calls

- Hub on HDMI-0 (2560x1440, page laid out at 1920x1080 as P115), recorded with `ffmpeg -f x11grab` plus the PipeWire analog monitor for app audio; stopped with SIGINT.
- Cat and waves: one hub window on the hosted demo, `x11grab` + audio; waves shown with both cameras in view so "alerts" and "stays quiet" appear in one shot.
- If Nano is not `available` at filming time, stop and tell the owner rather than filming a cloud-only take twice.
- `df -h /` checked before filming (24 GB free now; the item asks for 25 GB, takes are small).

## Process lines

- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of `superpowers:writing-plans`.
- When the chain reaches `superpowers:finishing-a-development-branch`, run `/pick done P131` first.
