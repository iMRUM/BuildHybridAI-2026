// Gemini 3.8 TTS returns a WAV file; older TTS models (and audio/l16 replies) return raw PCM
// (24 kHz, mono, 16-bit LE). Web Audio decodes WAV, so raw PCM gets wrapped.

export const TTS_SAMPLE_RATE = 24_000;

/** A 44-byte RIFF/WAVE header followed by the PCM bytes. */
export function pcmToWav(pcm: Uint8Array, sampleRate = TTS_SAMPLE_RATE): Uint8Array {
  const out = new Uint8Array(44 + pcm.length);
  const v = new DataView(out.buffer);
  const tag = (at: number, s: string) => {
    for (let i = 0; i < 4; i++) out[at + i] = s.charCodeAt(i);
  };
  const channels = 1;
  const bits = 16;
  tag(0, "RIFF");
  v.setUint32(4, 36 + pcm.length, true);
  tag(8, "WAVE");
  tag(12, "fmt ");
  v.setUint32(16, 16, true); // fmt chunk size
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, channels, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, (sampleRate * channels * bits) / 8, true);
  v.setUint16(32, (channels * bits) / 8, true);
  v.setUint16(34, bits, true);
  tag(36, "data");
  v.setUint32(40, pcm.length, true);
  out.set(pcm, 44);
  return out;
}

/** True when the bytes start with a RIFF…WAVE header. */
export function isWav(b: Uint8Array): boolean {
  if (b.length < 12) return false;
  const s = (from: number) => String.fromCharCode(b[from], b[from + 1], b[from + 2], b[from + 3]);
  return s(0) === "RIFF" && s(8) === "WAVE";
}
