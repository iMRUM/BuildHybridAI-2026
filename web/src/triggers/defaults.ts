/**
 * Trigger thresholds (spec §5.6).
 *
 * Tuning against tools/harness/clips/audio (realClips.test.ts, 2026-11-18):
 * - Level thresholds kept at the spec defaults. Room tone: no event. Baby crying
 *   (2, 3, far): a spike at onset; the 10 s gap holds the sustained report back
 *   inside a 6 s clip.
 * - Beeps (beeps.ts): the real alarms stay in the 2.7–3.6 kHz band between beeps
 *   (echo), so a beep is also required to be within 15 dB of the loudest in-band
 *   window of the last 1.5 s. T3 accepts gaps of 150–750 ms and needs no trailing
 *   pause (real-2 is looped with no pause).
 * - Results: smoke-alarm-real-1 T3 (fragile: matches at the range edges, beeps of
 *   350 and 750 ms), smoke-alarm-real-2 T3, smoke-alarm-t3-noisy T3, kettle-whistle
 *   no pattern (never in-band as beeps), microwave-beeps no pattern (its beeps are
 *   below the alarm band).
 * - P47 (2026-11-21, alarmStress.test.ts): distant variants of every real alarm (gain
 *   0.25/0.1, pink noise, echo). beepBandRatio 0.6 → 0.5: at ~10 dB SNR the band share
 *   of a beep window dips to 0.58 and split beep 1 of real-1. T3 beep length 750 → 1000 ms
 *   (beeps.ts): noise narrows the gap to the echo tail, so beep 3 of real-1 ran to 950 ms.
 *   Every negative clip and synthetic appliance beep still shows no pattern. Known limit:
 *   real-1 with echo (see KNOWN_LIMITS), and a timer copying T3 exactly.
 * - P55 (2026-11-22): clip window 4 s before + 1 s after → 2 s before + 3 s after the
 *   trigger (P46 sweep, owner's decision): the old clip held only ~1 s of the event.
 *   Same 5 s and price; the cloud verdict comes ~2 s later. The smoke-alarm hold
 *   (ALARM_HOLD_MS) still accepts a pattern heard within 6 s of the trigger.
 */
export const TRIGGER_DEFAULTS = {
  // video
  motionPixelDelta: 25,
  motionFraction: 0.02,
  motionMinGapMs: 3000,
  heartbeatQuietSec: 30,
  heartbeatActiveSec: 20,
  activeWindowSec: 120,
  greyWidth: 160,
  greyHeight: 90,
  greyFps: 3,
  jpegMaxSide: 640,
  jpegQuality: 0.8,
  frameRingMax: 6,
  frameRingSec: 6,
  recentFramesMax: 5,
  // audio
  spikeDb: 18,
  minLevelDbfs: -45,
  sustainDb: 10,
  sustainSec: 2,
  sustainGapToleranceMs: 300,
  audioMinGapMs: 10000,
  floorDownTauSec: 2,
  floorUpTauSec: 30,
  warmupSec: 3,
  beepBandRatio: 0.5,
  pcmRate: 16000,
  pcmRingSec: 12, // a 6 s-late alarm-pattern follow-up still finds [at − 2 s, at + 3 s] (8 s back)
  analysisWindowMs: 50,
  clipBeforeMs: 2000,
  clipAfterMs: 3000,
  // P77: steady ambient sound (birdsong) never fires the level trigger, so a mic with a custom audio
  // rule sends its most active 5 s every 10 min since its last audio event; not when the mic is silent.
  audioHeartbeatSec: 600,
  heartbeatSilenceDbfs: -70,
} as const;

export type TriggerConfig = { -readonly [K in keyof typeof TRIGGER_DEFAULTS]: number };
