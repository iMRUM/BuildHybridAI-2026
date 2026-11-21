# P33 — Generate missing demo clips on the quota (short design)

Item: `docs/queue/items/P33-generate-missing-demo-clips-on-the-quota.md`. Spec §10.4, §3.

## Intent

The owner has not filmed the staged fall or the attended fire (P04 is waiting), and P14 and P19 are blocked on them. Generate both with Veo on the Sprint 2 quota project (`fbailogic26vrt-3058`) before Mon 2026-11-23 midnight PT, while it is free. The cat stays real owner footage.

- **Goals:** at least 2 `fall` and 2 `fire-attended` clips that the harness scores correctly, delivered where P04's `build.sh` reads owner footage, each under 5 MB.
- **Non-goals:** no change to the app's runtime AI; no generated cat; no generated unattended fire (NIST clip stays).
- **Anti-goals:** a clip with logos, readable brand text or a real person's likeness; any account address or token in the repo; use of the quota after 2026-11-23 (billed).

## Approaches

- **A. Veo on Vertex AI via REST and a gcloud token (picked by the owner).** Real motion; needs a one-time `gcloud auth login` as the lab account in a separate gcloud configuration.
- B. Veo through the Gemini API with an AI Studio key: an extra secret, and the managed lab profile may block key creation.
- C. Imagen stills animated with ffmpeg: passes the frame-based harness but the fall has no motion; fallback only if Veo is refused.

## Design

- **Auth (owner step, once):** `gcloud config configurations create hearthguard-quota` then `gcloud auth login --no-launch-browser` as the lab account, project `fbailogic26vrt-3058`. The owner's default configuration is untouched. The script gets a token with `gcloud auth print-access-token --configuration hearthguard-quota`; nothing is written to disk by the script. Enable `aiplatform.googleapis.com` on the quota project if it is off (console via Chrome, or `gcloud services enable` with that configuration).
- **`tools/clipgen/`:** `generate.sh` (bash + curl + jq) and `prompts.json`. For each prompt it calls Vertex `predictLongRunning` on the Veo model, polls the operation, and saves the base64 MP4 as `assets/.cache/owner/<name>.mp4` under a target dir argument (default `.worktrees/P04`). Model id, aspect 16:9, 8 s, no generated audio (stripped by ffmpeg if the model adds it), `personGeneration: allow_adult`. A `--dry-run` prints requests only. README covers setup, cost note and the quota deadline.
- **Prompts:** static wall-mounted security-camera view, plain home interiors, no text, no logos, no screens, ordinary unbranded objects, adult actors.
  - `fall`, `fall-b`: an adult walks across a hallway / living room, trips and falls, and stays lying on the floor for the rest of the clip.
  - `fire-attended`, `fire-attended-b`: a person sits beside a lit candle on a table / a burning fireplace, clearly present and calm, in frame the whole clip.
  - A third fall variant (`fall-c`) is generated so the harness has ≥3 positives (it marks n<3 as "n too small").
- **Review:** contact sheet per clip (ffmpeg tile) inspected for logos, text, faces resembling real people; regenerate failures.
- **Delivery:** `fall.mp4` and `fire-attended.mp4` are the primary picks in P04's owner folder (what `build.sh` reads); the `-b`/`-c` variants sit next to them. Trimmed 720p H.264 copies, each under 5 MB, also go in `tools/harness/clips/visual/` with manifest entries (`person-fallen: true` for falls; `fire-attended: true`, `unattended-fire: false`, `unattended: false` for attended) and rows in `tools/harness/clips/LICENSES.md` marked synthetic (model, date). `build.sh` in P04 sets `OWNER_DUR` to 8 for these two.
- **Licences:** P04 branch `assets/LICENSES.md` gets rows for `demo/fall.mp4` and `demo/fire-attended.mp4`: "synthetic test footage, generated with <Veo model id> on 2026-11-2x, Hearthguard". Committed on the P04 branch (from the P04 worktree via `git -C`), since P04 owns that file.
- **Scoring:** harness on-device (Nano) and cloud (`harness:quota`) over the new clips. Pass: `person-fallen` matches every fall clip; attended clips give `unattended-fire` no match and `personPresent` true. Results go in the item Log.
- **Secrets:** run `tools/check-secrets.sh` before committing; no account address anywhere.

## Left to the builder

The exact Veo model id the project allows (prefer a fast Veo 3 variant, fall back to Veo 2), prompt wording tweaks after the first review, and frame windows in the manifest.

## Process lines

- When finishing-a-development-branch is reached, run `/pick done P33` first.
- You are already in this item's isolated worktree. Do not create another worktree (skip superpowers:using-git-worktrees).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute docs/superpowers/specs/2026-11-21-p33-generate-demo-clips-design.md` in place of superpowers:writing-plans.
