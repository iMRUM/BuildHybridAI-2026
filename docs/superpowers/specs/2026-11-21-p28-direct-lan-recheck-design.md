# P28: Recheck the phone's direct LAN path (short design)

Approved by the owner 2026-11-21.

## Intent

A phone camera node on the same Wi-Fi as the hub should connect directly when Android allows it: no relay cost, lower latency, video stays in the home. P27's TURN relay stays as the fallback, and ICE `iceTransportPolicy: "all"` already prefers a direct pair, so no routing code is expected.

## Findings before the test (2026-11-21)

- Pixel 7a, Android 17, Chrome 157.0.8103.80 (targetSdk 36), on home mesh Wi-Fi (`192.168.10.4`); hub laptop `192.168.10.6`.
- Opening `http://192.168.10.6:8765` in phone Chrome: Android rejects it (`appops get com.android.chrome ACCESS_LOCAL_NETWORK` rejectTime a few seconds old, uid mode `ignore`).
- `ACCESS_LOCAL_NETWORK: granted=true, flags=[REVOKED_COMPAT ...]` with no `USER_SET`. Bluetooth permissions in the Nearby devices group are user-granted. The Android docs say targetSdk-36 apps get an implicit grant; this device does not behave that way.
- Laptop ufw drops inbound UDP by default.

## Approaches

1. **Household-reachable settings only** (picked, with step 2 as a diagnostic): look for a Chrome app permission (Nearby devices / Local network) or Chrome site prompt the user can grant; open ufw for the LAN; check the selected ICE pair.
2. **adb override as a diagnostic**: `adb shell appops set --uid com.android.chrome ACCESS_LOCAL_NETWORK allow`. Proves whether anything else (ufw, ICE) blocks the direct path. Not something to ask of a household, so it never counts as "works".
3. Rejected: code workarounds (mDNS tricks, a native helper app). Out of scope; the stack is a Chrome web app only.

## Steps

1. Owner checks Settings → Apps → Chrome → Permissions (and Chrome site settings) for a local-network switch; toggles it.
2. Owner adds a temporary ufw rule allowing LAN UDP on the Wi-Fi interface.
3. Pair the node, read `chrome://webrtc-internals` on the hub: selected pair `host`/`srflx` vs `relay`.
4. If 1 found nothing, run the adb override, repeat 3, then restore with `appops set --uid ... default` (or reset).
5. Record exact steps and results in the P28 item Log.

## What changes

- If a household-reachable setting gives a direct pair: the node screen's "Can't reach the hub" hint and `web/src/sources/webrtc/README.md` name it (and the ufw note for Linux hubs).
- If not: the README section "Android 17: Chrome may have no LAN access" records the result with date and Android/Chrome versions; the hint stays as is.
- Non-goals: removing the relay, changing ICE config.

## Chain instructions

- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P28` first.
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of `superpowers:writing-plans`.
