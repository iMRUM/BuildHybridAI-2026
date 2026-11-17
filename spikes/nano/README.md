# P02 on-device Nano spike (throwaway)

Sends one camera frame to Gemini Nano through Firebase AI Logic in
`ONLY_ON_DEVICE` mode, validates the JSON answer, and measures latency.
Not used by the app.

## Chrome setup (once)

1. Chrome 139 or later (tested on 157).
2. `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input` → **Enabled**, then restart Chrome.
3. About 22 GB free disk for the model.

## Run

```bash
npm install
VITE_RECAPTCHA_SITE_KEY=<public site key from docs/firebase.md> npm run dev
```

Optional `VITE_APPCHECK_DEBUG_TOKEN` as in `spikes/p01-ailogic-check/README.md`
(on-device calls do not reach the backend, so App Check only matters for init).

On the page:

- **Availability** shows `LanguageModel.availability()` for image + text input.
  If it says `downloadable`, click **Download model** and wait for 100%.
- The source is the webcam, or a picked image file (**Use webcam** switches back).
  Picked images stay on disk; never commit them.
- Type a **Label** (e.g. "candle", "empty room", "cat"), then **Run 1** or **Run 20**.
  Each log line is `#i  <ms> ms  valid|INVALID(<reason>)  [label / source]  <ruleId:match@confidence p=personPresent "note">`.
- The summary counts every successful call since page load: the first is the cold call.
  Reload the page to measure a new cold call.
- **Copy log** puts the log on the clipboard for the P02 item Log.

Rules: 1 fire, flames or smoke · 2 a person is present · 3 a cat on a kitchen counter.

## Tests

```bash
npm test
```
