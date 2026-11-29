# P79 hosted check (2026-11-29)

**Where:** Firebase Hosting preview channel `p79` on `hearthguard-2026` (`https://hearthguard-2026--p79-fispnj3p.web.app`, expires 2026-12-01), built from the P79 branch merged with master `ee5dcd2`+`af42ad8`. The live site was not touched; another session had just redeployed it from master.

**How:** Playwright Chromium (no Gemini Nano), cookies, local storage and IndexedDB cleared. "Try the demo", then the camera picker's default home selection ("Start with 4 cameras": Living room fire, Den fire with someone there, Hallway fall, Kitchen cat), then "Check cameras in the cloud…" → "Allow cloud checks" at 13:36:34.3Z. Event times are the events' `createdAt` in Firestore (guest household `ESBIlqrPcCOibW3dlubJhycfzQV2`).

| Event | Camera | Seconds after consent |
|---|---|---|
| Unattended fire | Living room | 4.4 |
| Fire or smoke (people present) | Den | 4.5 |
| Cat on the kitchen counter | Kitchen | 9.6 |
| **Person fallen** | **Hallway** | **38.2** |
| Unattended fire (after the 120 s cooldown) | Living room | 123.9 |
| Fire or smoke (people present) | Den | 129.2 |
| Cat on the kitchen counter | Kitchen | 136.5 |
| Person fallen | Hallway | 178.6 |

Person fallen fires at 38 s, within the 90 s target, while both fire cameras keep matching. On the live site before P79 (P14 hosted check, 2026-11-28) it took about 5 min.

**Setup note:** the App Check reCAPTCHA Enterprise key `hearthguard` allows only `localhost`, `hearthguard-2026.web.app` and `hearthguard-2026.firebaseapp.com`. With the owner's approval the preview domain was added for the check (it took about 90 s to take effect) and removed afterwards. The key is back to those three domains.

**Seen, not P79:** from the preview origin, Storage blocks `demo-clips/manifest.json` by CORS (the bucket's CORS lists only the live origins), so P84's generated clips do not load there; the bundled clips do. Guest check-ins log `no-answer (speech failed: synthesis-failed)` in headless Chromium.

Screenshots: `2026-11-29-preview-1-picker.png`, `2026-11-29-preview-3-alerts.png`.
