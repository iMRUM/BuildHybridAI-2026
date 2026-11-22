# P28 Direct LAN Recheck Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Find out whether a household can enable a direct LAN WebRTC path from the Pixel 7a's Chrome to the hub, record it, and update the node hint and README to match.

**Architecture:** A device test (owner-assisted) decides which of two doc/copy outcomes ships. No routing code changes: ICE `iceTransportPolicy: "all"` already prefers a direct pair.

**Tech Stack:** adb, Android appops, ufw, Chrome `chrome://webrtc-internals`, React + Vitest (node screen).

**Spec:** `docs/superpowers/specs/2026-11-21-p28-direct-lan-recheck-design.md`

## Global Constraints

- UI copy in English. No secrets in the repo.
- The relay stays as fallback; do not change ICE config.
- Only a setting reachable in Android Settings or a Chrome prompt counts as "works for a household"; the adb override is a diagnostic only.
- Restore any adb appops override and temporary ufw rule after the test.

## Review Focus

- The hint must still render only in `cant-connect` and disappear on `live` (existing test covers; keep it).
- The hint must not tell users to do anything a household cannot (adb, flags).
- If the direct path needs a laptop firewall change, the README says so for Linux hubs; the phone hint does not mention ufw.
- Diagnostic overrides are reverted (appops `default`, ufw rule deleted), and the Log says so.
- README versions and date are exact (Android 17, Chrome 157.0.8103.80, 2026-11-21).

---

### Task 1: Device test

**Files:** none (results go to Task 2).

- [ ] **Step 1:** Owner opens Settings → Apps → Chrome → Permissions on the Pixel and reports any Nearby devices / Local network entry; toggle off/on. Recheck with `adb shell appops get com.android.chrome ACCESS_LOCAL_NETWORK` and a fresh probe `adb shell am start -a android.intent.action.VIEW -d http://192.168.10.6:8765/p28-probe com.android.chrome`. Pass = uid mode `allow` and no new rejectTime.
- [ ] **Step 2:** Owner runs `sudo ufw allow in on wlp0s20f3 proto udp from 192.168.10.0/24`.
- [ ] **Step 3:** Hub (laptop Chrome, hosted app) open with `chrome://webrtc-internals`; phone pairs via the join link; read the selected candidate pair's local/remote candidate types.
- [ ] **Step 4:** If Step 1 did not reach `allow`: `adb shell appops set --uid com.android.chrome ACCESS_LOCAL_NETWORK allow`, restart Chrome on the phone, repeat Step 3. Then `adb shell appops set --uid com.android.chrome ACCESS_LOCAL_NETWORK default`.
- [ ] **Step 5:** Owner removes the ufw rule (`sudo ufw delete allow in on wlp0s20f3 proto udp from 192.168.10.0/24`).

### Task 2: Record the outcome

**Files:**
- Modify: `web/src/sources/webrtc/README.md` (section "Android 17: Chrome may have no LAN access")
- Modify (only if a household setting worked): `web/src/ui/node/NodeScreen.tsx:51-52` (`CANT_CONNECT_HINT`), `web/src/ui/node/NodeScreen.test.tsx:142-160`

- [ ] **Step 1 (household setting worked):** Update the test's expected hint string to add one sentence naming the setting, e.g. "On Android, allow Chrome's <exact setting name> in Settings → Apps → Chrome → Permissions." Run `npm --prefix web test -- NodeScreen` → FAIL; update `CANT_CONNECT_HINT` to match; rerun → PASS.
- [ ] **Step 2:** README: replace the "P28 rechecks…" sentence with the dated result (2026-11-21, Android 17, Chrome 157.0.8103.80): what was tried, the selected pair seen with and without the override, and the ufw note for Linux hubs.
- [ ] **Step 3:** `npm --prefix web test` and `npm --prefix web run build` pass; commit `docs(P28): record the direct LAN recheck`.
