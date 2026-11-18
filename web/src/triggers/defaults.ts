/**
 * Trigger thresholds (spec §5.6). Tuned values and per-clip results are noted
 * here after the real-clip checks (Task 6).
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
  pcmRingSec: 10,
  analysisWindowMs: 50,
  clipBeforeMs: 4000,
  clipAfterMs: 1000,
} as const;

export type TriggerConfig = { -readonly [K in keyof typeof TRIGGER_DEFAULTS]: number };
