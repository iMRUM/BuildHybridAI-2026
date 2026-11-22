# P28 — Recheck the phone's direct LAN path (Android local-network access)

Status lives in the index (`../README.md`), not here.

## Why

P27 routes a phone on the same Wi-Fi as the hub through a TURN relay (coturn on a GCE e2-micro), because Android 17 (Chrome 157) blocks Chrome's local-network traffic on the Pixel 7a (`ACCESS_LOCAL_NETWORK` uid mode `ignore`, even with "Nearby devices" allowed). A direct LAN path would cost nothing, add no latency, and keep even the encrypted video inside the home. The owner asked (2026-11-19) to check it again later.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.1 (phone camera nodes over WebRTC)
- `docs/queue/items/P11-phone-camera-node.md`, Log entry 2026-11-19 (the finding)
- `docs/queue/items/P27-phone-node-on-home-wi-fi-turn-fallback.md` and its spec `docs/superpowers/specs/2026-11-19-p27-phone-turn-relay-design.md`
- `web/src/sources/webrtc/README.md`, section "Android 17: Chrome may have no LAN access"
- Android docs: https://developer.android.com/privacy-and-security/local-network-permission

## Decided

- ICE uses `iceTransportPolicy: "all"` (P27), so if a direct pair works it wins over the relay automatically; no routing code should be needed.
- The relay stays as the fallback.

## Open question

Can the user grant Chrome local-network access on Android 17 (an app permission, a Chrome site prompt, or a newer Chrome default)? What does the hub laptop need (ufw drops inbound UDP by default), and is that reasonable to ask of a household? If it works, how does the node screen point users to it?

## Done when

- The Pixel 7a on home Wi-Fi with whatever the user can grant is checked, and `chrome://webrtc-internals` on the hub shows which pair is selected (`host`/`srflx` vs `relay`). The result and the exact steps are recorded in this Log.
- If a direct path is reachable, the node screen's "Can't reach the hub" hint and the webrtc README name the permission or setting to turn on.
- If not, the README says so with the date and Chrome/Android versions tested.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-19 created at the owner's request from the P27 session (P27 chose the GCE coturn relay; this rechecks the direct path later).
- 2026-11-21 done. Spec `docs/superpowers/specs/2026-11-21-p28-direct-lan-recheck-design.md`, plan `docs/superpowers/plans/2026-11-21-p28-direct-lan-recheck.md`. Direct LAN path works after a Settings toggle a household can do.
  - Before: Pixel 7a, Android 17, Chrome 157.0.8103.80 (targetSdk 36), "Nearby devices" = Allow, yet `ACCESS_LOCAL_NETWORK: granted=true, flags=[REVOKED_COMPAT ...]` (no `USER_SET`), uid mode `ignore`; opening `http://<hub LAN IP>:8765` in phone Chrome logged a fresh `rejectTime`.
  - Fix: Settings → Apps → Chrome → Permissions → Nearby devices → "Don't allow" (confirm "Don't allow anyway"), then "Allow". The flag becomes `USER_SET`, the uid `ignore` clears, the next LAN request is allowed (`time` fresh, no new reject). Turning it off kills Chrome (pid changed), so the node page reloads stopped and needs Start.
  - Check: hosted app, hub in laptop Chrome, phone node Start on home Wi-Fi. `chrome://webrtc-internals` cannot be opened by the browser extension, so the hub tab's `RTCPeerConnection` was hooked and `getStats()` read (same data): selected pair local `prflx 192.168.10.6` ↔ remote `host 192.168.10.4`, UDP, RTT 4 ms, 2 MB received. Not relayed.
  - ufw: a leftover P11 rule (allow UDP from 192.168.10.0/24, rule 15) was in place for the first run; the owner deleted it, the node was stopped and restarted, and the pair was again direct (`prflx`/`host` UDP, RTT 6 ms) with ufw at default input DROP. A Linux hub needs no firewall rule. The adb appops override was not needed (nothing to restore).
  - Code: node "Can't reach the hub" hint names the toggle and says to tap Start after (`web/src/ui/node/NodeScreen.tsx`); `web/src/sources/webrtc/README.md` "Android 17" section records the fix, versions, date and the ufw finding.
  - Tests: `npm --prefix web test` 95 files / 1015 tests pass; `npm --prefix web run build` clean. NodeScreen hint test went RED→GREEN twice (initial copy, then the review fix).
  - Final review (fresh reviewer, Opus): fixed the missing "tap Start" (verified on the Pixel) and removed the home Wi-Fi name from the spec. Deferred minors: README says "related" where conntrack is ESTABLISHED; cause generalised from one device; hint never fires for relay-only users; hint length; Android sentence also shows on other platforms; plan checkboxes unticked.
  - Session: `8feaddc7-be2c-47bb-af05-e8d3b177c0fe` (resume with `claude --resume 8feaddc7-be2c-47bb-af05-e8d3b177c0fe`).
