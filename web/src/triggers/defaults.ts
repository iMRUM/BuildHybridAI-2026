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
  beepBandRatio: 0.6,
  pcmRate: 16000,
  pcmRingSec: 12, // a 6 s-late alarm-pattern follow-up still finds [at − 4 s, at + 1 s]
  analysisWindowMs: 50,
  clipBeforeMs: 4000,
  clipAfterMs: 1000,
} as const;

export type TriggerConfig = { -readonly [K in keyof typeof TRIGGER_DEFAULTS]: number };
