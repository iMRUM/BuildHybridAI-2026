// Test-only signal helpers (16 kHz unless stated). Deterministic noise.
export const RATE = 16000;

export function silence(sec: number, rate = RATE): Float32Array {
  return new Float32Array(Math.round(sec * rate));
}

export function tone(freq: number, sec: number, amp: number, rate = RATE): Float32Array {
  const n = Math.round(sec * rate);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = amp * Math.sin((2 * Math.PI * freq * i) / rate);
  return out;
}

export function noise(sec: number, amp: number, seed = 1, rate = RATE): Float32Array {
  const n = Math.round(sec * rate);
  const out = new Float32Array(n);
  let s = seed >>> 0 || 1;
  for (let i = 0; i < n; i++) {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    out[i] = amp * (((s >>> 0) / 0xffffffff) * 2 - 1);
  }
  return out;
}

export function concat(...parts: Float32Array[]): Float32Array {
  const out = new Float32Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

/** Adds `b` onto `a` (same length or shorter), returning a new array. */
export function mix(a: Float32Array, b: Float32Array): Float32Array {
  const out = a.slice();
  for (let i = 0; i < Math.min(a.length, b.length); i++) out[i] += b[i];
  return out;
}

/** Splits into consecutive windows of `ms`, yielding [window, endAtMs]. */
export function* windows(sig: Float32Array, ms = 50, startAt = 0, rate = RATE): Generator<[Float32Array, number]> {
  const n = Math.round((ms * rate) / 1000);
  for (let i = 0; i + n <= sig.length; i += n) yield [sig.subarray(i, i + n), startAt + ((i + n) * 1000) / rate];
}

/** A delayed, attenuated copy added on top (a room reflection). */
export function echo(sig: Float32Array, delayMs: number, gain: number, rate = RATE): Float32Array {
  const d = Math.round((delayMs * rate) / 1000);
  const out = sig.slice();
  for (let i = d; i < sig.length; i++) out[i] += gain * sig[i - d];
  return out;
}

/** Pink-ish noise: white noise through a leaky integrator, renormalised to `amp` peak. */
export function pink(sec: number, amp: number, seed = 1, rate = RATE): Float32Array {
  const w = noise(sec, 1, seed, rate);
  const out = new Float32Array(w.length);
  let b0 = 0, b1 = 0, b2 = 0;
  let peak = 0;
  for (let i = 0; i < w.length; i++) {
    b0 = 0.99765 * b0 + w[i] * 0.099046;
    b1 = 0.963 * b1 + w[i] * 0.2965164;
    b2 = 0.57 * b2 + w[i] * 1.0526913;
    out[i] = b0 + b1 + b2 + w[i] * 0.1848;
    peak = Math.max(peak, Math.abs(out[i]));
  }
  return out.map((v) => (v / peak) * amp);
}
