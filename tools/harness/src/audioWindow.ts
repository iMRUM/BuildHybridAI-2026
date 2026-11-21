// The audio the app would send for a harness clip (P46 spec §5.1): the clip is played into the
// app's own TriggerEngine after a room-tone warm-up, and the window is the engine's clip window
// [at − clipBeforeMs, at + clipAfterMs] around the first trigger. Also returns the beep pattern the
// router needs before it accepts a cloud smoke-alarm match.
import type { AudioClip } from "../../../web/src/inference/cloud/types";
import { ALARM_HOLD_MS } from "../../../web/src/inference/router/audio";
import { TRIGGER_DEFAULTS, TriggerEngine, type AlarmPattern, type AudioEngineEvent } from "../../../web/src/triggers";
import { encodeWav } from "../../../web/src/triggers/pcmRing";

const RATE = TRIGGER_DEFAULTS.pcmRate;
const WARMUP_SEC = 4;
const TAIL_SEC = 2;
const BLOCK = RATE / 50; // 20 ms, as the worklet forwards

export type AppAudioWindow = { samples: Float32Array; triggered: boolean; alarmPattern: AlarmPattern; rate: number };

function tailNoise(n: number): Float32Array {
  // Faint deterministic noise, as realClips.test.ts appends: keeps the level detector fed.
  const out = new Float32Array(n);
  let s = 12;
  for (let i = 0; i < n; i++) {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    out[i] = ((s / 0x7fffffff) * 2 - 1) * 0.001;
  }
  return out;
}

function slice(sig: Float32Array, fromMs: number, toMs: number): Float32Array {
  const a = Math.max(0, Math.round((fromMs * RATE) / 1000));
  const b = Math.min(sig.length, Math.round((toMs * RATE) / 1000));
  return sig.slice(a, Math.max(a, b));
}

/** Start (ms) of the loudest 1 s of the signal (0 if shorter than 1 s), by RMS over 50 ms steps. */
function loudestSecondMs(sig: Float32Array): number {
  const win = RATE;
  const step = RATE / 20;
  let best = 0;
  let bestStart = 0;
  for (let start = 0; start + win <= sig.length; start += step) {
    let e = 0;
    for (let i = start; i < start + win; i++) e += sig[i] * sig[i];
    if (e > best) {
      best = e;
      bestStart = start;
    }
  }
  return (bestStart * 1000) / RATE;
}

/** `clip` and `roomTone` are 16 kHz mono samples. */
export function appAudioWindow(
  clip: Float32Array,
  roomTone: Float32Array,
  beforeMs: number = TRIGGER_DEFAULTS.clipBeforeMs,
  afterMs: number = TRIGGER_DEFAULTS.clipAfterMs,
): AppAudioWindow {
  const warm = roomTone.subarray(0, WARMUP_SEC * RATE);
  // The tail is long enough for any after-window: the house keeps listening after the sound.
  const tail = Math.max(TAIL_SEC, Math.ceil(afterMs / 1000) + 1) * RATE;
  const sig = new Float32Array(warm.length + clip.length + tail);
  sig.set(warm, 0);
  sig.set(clip, warm.length);
  sig.set(tailNoise(tail), warm.length + clip.length);

  const engine = new TriggerEngine(0, { clipBeforeMs: beforeMs });
  const events: AudioEngineEvent[] = [];
  for (let i = 0; i < sig.length; i += BLOCK) {
    const c = sig.subarray(i, Math.min(sig.length, i + BLOCK));
    events.push(...engine.pushPcm(c, ((i + c.length) * 1000) / RATE));
  }
  const first = events[0];
  if (!first) {
    // No trigger: the app would not call the cloud. For the cloud-only column, take a full-length
    // window starting `beforeMs` before the clip's loudest second, shifted to stay inside the signal.
    const s = (warm.length * 1000) / RATE + loudestSecondMs(clip);
    const len = beforeMs + afterMs;
    const total = (sig.length * 1000) / RATE;
    const from = Math.max(0, Math.min(s - beforeMs, total - len));
    return { samples: slice(sig, from, from + len), triggered: false, alarmPattern: null, rate: RATE };
  }
  const pattern = events.find((e) => e.alarmPattern && e.at >= first.at && e.at <= first.at + ALARM_HOLD_MS)?.alarmPattern ?? null;
  return { samples: slice(sig, first.at - beforeMs, first.at + afterMs), triggered: true, alarmPattern: pattern, rate: RATE };
}

function base64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export async function windowToClip(w: AppAudioWindow): Promise<AudioClip> {
  const bytes = new Uint8Array(await encodeWav(w.samples, w.rate).arrayBuffer());
  return { mimeType: "audio/wav", data: base64(bytes), durationMs: Math.round((w.samples.length * 1000) / w.rate) };
}
