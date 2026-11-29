# P90: Light mode notes (Impeccable pass)

Shots: `light/` (Light chosen) and `dark/` (Dark chosen), every screen at 1440×900, plus phone screens at 412×915,
taken against the emulators with `shots.mjs` (`node shots.mjs <out> light|dark`, Playwright).

The light tokens on `:root` (P40) held up across every screen once they were seen together. Light mode keeps
them and fixes what was only ever drawn for a dark page:

- **The painting's fades (sign-in, join, the picker band)** mixed into a fixed walnut, so in Light the words
  sat on a muddy brown band (the tagline was hard to read). They now mix from `var(--bg)`: walnut in Dark (the
  same rgba as before), parchment in Light.
- **Lines drawn in `--accent`** (the loading spinner, the demo card's focus ring) are 1.94:1 on parchment.
  They now use `--accent-line`, which equals `--accent` in Dark.
- **The menu's radio dot** is drawn in CSS (`.menu-radio-fill`), not a text glyph.

Kept dark in both themes, by decision: the live camera, camera tiles and their footage, person boxes and
their labels, the demo picker's select circles over photos, the sound tiles. QR codes stay white.

Dark unchanged: the shots before and after P90 differ only in the playing video, the "Since …" timestamp,
the new radio dot, and the painting fades by under 8/255 (rounding of `color-mix`). `tokens.test.ts` pins
every dark value.

Not exercised in the shots (no Gemini Nano and no alarm in a headless run): the path of light's pools and
the red alarm block. Their colours are the shared meaning tokens, covered by the contrast pairs.
