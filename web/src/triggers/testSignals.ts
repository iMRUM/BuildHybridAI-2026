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
