# P87: on-device re-check of the curated contrast-pair clips

Date 2026-11-29. Run file: `docs/evidence/runs/2026-11-29-p87-curated-recheck.json`.

**Why.** The creek and waves rules are cloud-confirmed (`confirmInCloud: true`), so a clip alerts only if on-device Nano says yes and then the cloud says yes. P87 picked clips that P53's cloud eval (`docs/evidence/runs/2026-11-22-p53-custom-rules-quota.json`) judged correctly. That leaves one gap: a positive clip that Nano misses never reaches the cloud, so it would never alert. Calm clips need no on-device check: the cloud already said no to each of them, and the alert needs both.

**How.**
- The harness ran in on-device mode in the owner's Chrome with Gemini Nano ready, device prompt v2 (the hub's prompt).
- Rules: P53's `flooding` and `dangerous-waves`, word for word as the demo seeds them.
- Clips: the 16 curated positives in `web/src/demo/p53Clips.ts`, 4 frames each, with the harness's frame plan.

**Result.**

| rule | clips | on-device yes | dropped |
|---|---|---|---|
| dangerous-waves (`demo-waves`) | 8 | 8 | 0 |
| flooding (`demo-creek`) | 8 | 8 | 0 |

Every curated positive passes the on-device step, so `p53Clips.ts` is unchanged and no `--exclude` is needed. Each card keeps its full list: creek 8, creek-calm 6, waves 8, waves-calm 8, chainsaw 8.

## Calm cards through the app's own path (2026-11-29, after the App Check fix)

**Why.** The P53 verdicts came from the harness. On the hosted and local hubs, the app's real cloud double-check (prompt v5, `gemini-3.5-flash-lite`, the hub's own frames) confirmed the calm creek's first clip as flooding at 14:44 ("water is actively flooding the road during heavy rain").

**How.**
- Local hub (dev, emulators, real AI Logic) with only Creek, calm day and Calm waves, about 4 minutes.
- In that time both cards cycled through every clip: 6 calm-creek, 8 calm-waves.
- Each event was recorded with the clip that was playing when it appeared.

**Result.**
- Every cloud check in the run said no: Creek flooding and Unattended fire on `gen-p53-flooding-n2-7`, and Dangerous waves on `gen-p53-dangerous-waves-n0-1`.
- No calm clip was confirmed, and no 401s: repeated calls with the standard token work with replay protection on Monitoring.
- `gen-p53-flooding-n2-2` is excluded anyway, because of the earlier confirmation (the verdict is inconsistent).

Calm creek keeps 5 clips; calm waves keeps 8.
