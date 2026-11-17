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

## Open question

Seeding and reset; looping clips as sources; what a judge without Nano sees; how caps are enforced.

## Done when

- On a fresh Chrome profile on the hosted URL, one click opens a demo household where fire, cat, fall and baby-crying events fire from bundled clips.
- On a machine without Nano, the pause or consent flow is clear and the cloud mode still demonstrates the rules.
- The cap is enforced, and it is changeable via Remote Config.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.
