# P01 AI Logic check (throwaway)

Proves one cloud Firebase AI Logic call works with App Check enforced.

```bash
npm install
VITE_RECAPTCHA_SITE_KEY=<public site key from docs/firebase.md> npm run dev
```

Environment variables (pass on the command line, or put them in a gitignored `.env.local`):

| Variable | What |
|---|---|
| `VITE_RECAPTCHA_SITE_KEY` | Public reCAPTCHA Enterprise site key |
| `VITE_APPCHECK_DEBUG_TOKEN` | Optional. A debug token registered in the console. Never commit it. If unset, the SDK generates one, prints it to the browser console ("App Check debug token: ..."), and keeps it in that browser profile; register that one. |

Click **Call cloud model**: `OK: ready` means success; `APP CHECK FAILED: ...` means the token is not registered or enforcement is misconfigured.
