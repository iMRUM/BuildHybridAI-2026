# P128 — New app icon from appIcon.png (short design)

Item: `docs/queue/items/P128-new-app-icon-from-appicon-png.md`. Size: a small change.

- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- When the chain reaches `superpowers:finishing-a-development-branch`, run `/pick done P128` first.
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).

## Intent

The owner (2026-11-30) has a new app icon, `appIcon.png` (1254×1254 RGB; a phone with a camera and orange signal arcs, embossed on a peach rounded tile, on a peach background with a drop shadow). It matches the spec §12 repositioning ("a private AI camera for any place"). It becomes what a device shows on its home screen, in the installed app, in push notifications and in the browser tab.

## Goals

- `web/public/icons/icon-512.png` and `icon-192.png` (manifest `any`, and the push icon in `functions/src/notify.ts`, same path) come from the new image.
- A new `web/public/icons/apple-touch-icon.png` (180×180), linked from `web/index.html` instead of `icon-192.png`.
- A new `web/public/icons/icon-512-maskable.png`, which the manifest's `maskable` entry points to.
- The tab favicon (owner's choice, 2026-11-30): the new icon, simplified. `web/public/favicon.svg` is hand-drawn as the phone and two arcs with thick strokes that stay crisp at 16–32 px. `favicon-32.png` is rendered from it.

## Non-goals and anti-goals

- The header lantern `Mark` (`web/src/ui/shell/Mark.tsx`) stays (Settled 2026-11-30: the name and mark stay).
- No new npm dependency.
- It is a failure if the maskable icon's arcs are clipped by an Android circle mask, if the favicon is an unreadable blur, or if the tile shows inside a visible square frame.

## Constraints

- Generated-assets rule: the canonical source goes to `assets/generated/P128/appIcon.png`, with `assets/generated/P128/LICENSES.md`: "Synthetic (generated)", Codex CLI / OpenAI image model, 2026-11-30. The prompt is the owner's if they supply it; otherwise "prompt not kept".
- The untracked root copy is not touched from this worktree. The owner deletes it after the merge, or `/pick done` notes it.
- Hosting deploys from master only, after the merge. Then check the live bundle.
- Deadline: 2026-11-30 14:00 PT.

## Approaches

- **A (chosen by the owner): crop and resize with Pillow; hand-draw only the favicon.**
  - Crop to the tile's bounding box, then resize to 512, 192 and 180.
  - Maskable: the artwork is scaled into the centre 80% safe zone of a 512 canvas filled with the background peach (sampled from the image).
  - The favicon SVG is hand-drawn, keeping the current light/dark amber `prefers-color-scheme` style, and is rendered to a 32 px PNG with headless Chrome or Playwright.
  - This keeps the owner's felt artwork exactly, and it is fastest.
- **B: redraw the whole icon as a vector.** It would be crisp at every size, but it loses the felt texture and is slower. Rejected.
- **C: `pwa-asset-generator`.** It adds a dependency and a Chromium download, and still does not solve the favicon. Rejected.

## Decided details

- A small script, `tools/icons/make_icons.py` (Pillow; run with `python3 -I`), makes the PNGs from `assets/generated/P128/appIcon.png`, so the set can be regenerated.
- The manifest `any` icon: the tile is cropped with a little margin. Whether to keep the tile's rounded corners on a transparent background, or to use a full square, is the builder's call after looking at both on an installed PWA.
- Impeccable: run the fitting command (critique or polish) on the icon set and favicon at real sizes (16, 32, 180, 192, and the maskable under a circle mask). Apply its findings or turn each down with a reason.
- Tests: keep `headTheme.test.ts` passing. Add a check that every manifest icon file and the apple-touch link exist. `notify.test.ts` is unchanged, since the path is the same.

## Left to the builder

The exact crop margins, the stroke widths in the favicon SVG, and the PNG optimisation.

## Done when (from the item)

- The hosted app serves the new manifest icons, apple-touch icon and favicon. This is checked in Chrome: an installed PWA or a home-screen shortcut shows the new icon, and the maskable version is not cropped.
- The provenance is recorded in `assets/generated/P128/LICENSES.md`.
- The `web/` tests pass.
