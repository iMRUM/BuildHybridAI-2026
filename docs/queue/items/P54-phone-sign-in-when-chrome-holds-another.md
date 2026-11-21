# P54 — Phone sign-in when Chrome holds another Google account

Status lives in the index (`../README.md`), not here.

## Why

On a phone whose Chrome is signed in to a different Google account, `signInWithPopup` never reaches Google's account picker: `accounts.google.com` answers 204, the request is aborted, and Chrome opens its own account settings, so the popup stays blank. That phone cannot join as a camera node or an alerts phone (guests cannot pair). Found on a Galaxy A7 (Android 8, Chrome 101) during P34's live test, 2026-11-21; an Incognito tab avoids it. Family phones are often signed in to someone else's account.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.5 (app modes, pairing) and §5.6 (Google sign-in)
- `web/src/auth/google.ts` (`signInWithGoogle` = `signInWithPopup`), `web/src/auth/SignIn.tsx`
- `docs/queue/knowledge-log.md`, 2026-11-21 P34 entry (the finding)

## Decided

- Owner approved queueing this (2026-11-21).

## Open question

`signInWithRedirect` on mobile browsers, or a hint ("Open this link in an Incognito tab") after the popup fails or times out? Does redirect work with the hosted `authDomain` (`hearthguard-2026.firebaseapp.com` vs `web.app`, third-party storage on older Chrome)?

## Done when

- On that Galaxy (a normal tab, Chrome signed in to another account) the owner signs in and pairs as a node on the hosted app.
- A test covers the fallback path; `cd web && npm test` and `npm run build` pass; deployed with `hosted:firebase`.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-21: added by `/superbrainstorming` extend mode, from P34's live test on the Galaxy A7. Owner approved queueing it.
