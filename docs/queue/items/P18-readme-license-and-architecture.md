# P18 — README, license and architecture

Status lives in the index (`../README.md`), not here.

## Why

Stage One of judging is pass/fail on submission requirements: the repo must explain itself and carry a visible licence.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §3 (rules: repo, license, no secrets, disclosure)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §2 items 2 and 4
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §1 (why hybrid)

## Decided

- Apache-2.0, visible in the GitHub About section.
- The repo is public on GitHub.

## Open question

What story does the README tell: value proposition, then hybrid architecture, then setup?

## Done when

- LICENSE (Apache-2.0) is detected and shown on the GitHub repo page.
- The README covers the value proposition, features, how Firebase AI Logic is used (with code pointers), the hybrid architecture diagram, setup and run steps, a disclosure of pre-existing code, and a note that this complements a smoke detector.
- A secret scan of the repo is clean.
- An accuracy table from the P32 runs is in the README, with the P53 custom-rules-beyond-the-home table (P53's Log; P69's updated audio rows if it lands first), and the Live API / TTS / `PREFER_ON_DEVICE` features that landed are described with code pointers.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.
- 2026-11-21 amendment (spec §10.5): now depends on P32. *Done when* also needs an accuracy table from the P32 harness runs (precision and recall per rule, on-device vs cloud, cloud calls avoided) and a mention of the Live API, TTS and `PREFER_ON_DEVICE` features (P34-P37) that have landed.
- 2026-11-22: amended (owner, via P53 follow-up): the README accuracy section also carries P53's custom-rule table (8 rules beyond the home, from P53's Log), with P69's audio rows when available.
