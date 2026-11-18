# P14 — Try-the-demo household

Status lives in the index (`../README.md`), not here.

## Why

Rules §6 require free, unrestricted testing access. Judges have only Chrome, and maybe no Nano.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §2 item 5 (Try the demo)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.3 (Nano unavailable flow)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §3 (testing access, no secrets)

## Decided

- "Try the demo" signs in anonymously and seeds a demo household from bundled clips.
- A per-household daily cloud cap comes from Remote Config.
- Guests use the shared demo household; they no longer get a `households/{uid}` of their own (added 2026-11-18, from P03).

## Open question

Seeding and reset; looping clips as sources; what a judge without Nano sees; how caps are enforced.

## Done when

- On a fresh Chrome profile on the hosted URL, one click opens a demo household where fire, cat, fall and baby-crying events fire from bundled clips.
- On a machine without Nano, the pause or consent flow is clear and the cloud mode still demonstrates the rules.
- The cap is enforced, and it is changeable via Remote Config.
- A guest sign-in creates no `households/{uid}` document, and the guest households created before this item are removed once (the base rules from P03 are updated to match).

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-18 amendment: P03 creates a household per guest ("Continue as guest"), so they pile up. Owner agreed this item replaces that with the shared demo household and cleans up the existing guest households once. Added to *Decided* and *Done when*.
