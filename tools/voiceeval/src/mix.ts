// Mixing a check-in case into a 10 s clip (P49), with plain Web Audio: gain, synthetic room
// echo (decaying noise), a band-limited TV bed, pink noise. Browser only.
import type { Case, Mix } from "./cases";

export const RATE = 48_000;
export const CLIP_S = 10;

const db = (x: number) => Math.pow(10, x / 20);

/** Deterministic per-case randomness, so a re-render gives the same noise. */
function rng(seedText: string): () => number {
  let h = 2166136261;
  for (const ch of seedText) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Room impulse response: exponentially decaying white noise. */
function impulse(ctx: BaseAudioContext, room: Mix["room"], rand: () => number): AudioBuffer | null {
  if (room === "none") return null;
  const seconds = room === "small" ? 0.3 : 0.9;
  const n = Math.floor(seconds * RATE);
  const buf = ctx.createBuffer(1, n, RATE);
  const d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (rand() * 2 - 1) * Math.exp((-6.9 * i) / n); // -60 dB at the end
  return buf;
}

/** Pink noise (Paul Kellet's filter), RMS about 1/sqrt(2)·peak, peak-normalised to 1. */
function pinkNoise(ctx: BaseAudioContext, seconds: number, rand: () => number): AudioBuffer {
  const n = Math.floor(seconds * RATE);
  const buf = ctx.createBuffer(1, n, RATE);
  const d = buf.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, peak = 0;
  for (let i = 0; i < n; i++) {
    const w = rand() * 2 - 1;
    b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
    b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
    d[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362;
    b6 = w * 0.115926;
    peak = Math.max(peak, Math.abs(d[i]));
  }
  for (let i = 0; i < n; i++) d[i] /= peak || 1;
  return buf;
}

/** Sends `node` into the destination dry and through the room, more echo for a large room. */
function throughRoom(ctx: BaseAudioContext, node: AudioNode, ir: AudioBuffer | null, room: Mix["room"]) {
  const dry = ctx.createGain();
  dry.gain.value = room === "large" ? 0.45 : room === "small" ? 0.85 : 1;
  node.connect(dry).connect(ctx.destination);
  if (!ir) return;
  const conv = ctx.createConvolver();
  conv.normalize = true;
  conv.buffer = ir;
  const wet = ctx.createGain();
  wet.gain.value = room === "large" ? 0.6 : 0.3;
  node.connect(conv).connect(wet).connect(ctx.destination);
}

/** Speech synthesiser for the eval: WAV bytes for `text` in `voice` with a style line. */
export type EvalSynth = (text: string, voice: string, style: string) => Promise<Uint8Array>;

const decoder = () => new OfflineAudioContext(1, 1, RATE);
export async function decodeWav(bytes: Uint8Array): Promise<AudioBuffer> {
  return decoder().decodeAudioData(bytes.slice().buffer);
}

/** Peak-normalise to -3 dBFS only when the mix clips. */
function unclip(buf: AudioBuffer): AudioBuffer {
  const d = buf.getChannelData(0);
  let peak = 0;
  for (const x of d) peak = Math.max(peak, Math.abs(x));
  if (peak > 1) for (let i = 0; i < d.length; i++) d[i] *= db(-3) / peak;
  return buf;
}

/** Renders one case into a mono 10 s buffer at 48 kHz. */
export async function renderCase(c: Case, synth: EvalSynth): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(1, CLIP_S * RATE, RATE);
  const rand = rng(c.id);
  const ir = impulse(ctx, c.mix.room, rand);
  for (const s of c.speech) {
    const src = ctx.createBufferSource();
    src.buffer = await decodeWav(await synth(s.text, s.voice, s.style));
    const g = ctx.createGain();
    g.gain.value = db(c.mix.speechGainDb);
    src.connect(g);
    throughRoom(ctx, g, ir, c.mix.room);
    src.start(s.atMs / 1000);
  }
  if (c.bed?.kind === "tv" && c.bed.text) {
    const src = ctx.createBufferSource();
    src.buffer = await decodeWav(await synth(c.bed.text, c.bed.voice ?? "Puck", "Read like a TV news presenter:"));
    const band = ctx.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.value = Math.sqrt(300 * 3400);
    band.Q.value = Math.sqrt(300 * 3400) / (3400 - 300);
    const g = ctx.createGain();
    g.gain.value = db(c.bed.gainDb);
    src.connect(band).connect(g);
    throughRoom(ctx, g, ir, c.mix.room === "none" ? "none" : "small");
    src.start(0.2);
  }
  const noise = (gainDb: number) => {
    const src = ctx.createBufferSource();
    src.buffer = pinkNoise(ctx, CLIP_S, rand);
    const g = ctx.createGain();
    g.gain.value = db(gainDb);
    src.connect(g).connect(ctx.destination);
    src.start(0);
  };
  noise(c.mix.noiseDb);
  if (c.bed?.kind === "noise") noise(c.bed.gainDb);
  return unclip(await ctx.startRendering());
}

/** Puts a clean phrase through a large room with noise (for the TTS clarity test). */
export async function mixRoom(buf: AudioBuffer, room: Mix["room"], noiseDb: number): Promise<AudioBuffer> {
  const seconds = buf.duration + 1;
  const ctx = new OfflineAudioContext(1, Math.ceil(seconds * RATE), RATE);
  const rand = rng(`room-${buf.length}`);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  throughRoom(ctx, src, impulse(ctx, room, rand), room);
  src.start(0.3);
  const n = ctx.createBufferSource();
  n.buffer = pinkNoise(ctx, seconds, rand);
  const g = ctx.createGain();
  g.gain.value = db(noiseDb);
  n.connect(g).connect(ctx.destination);
  n.start(0);
  return unclip(await ctx.startRendering());
}

/** Encodes like the app records: MediaRecorder WebM/Opus, in real time. */
export async function encodeOpus(buf: AudioBuffer): Promise<Blob> {
  const ctx = new AudioContext({ sampleRate: RATE });
  try {
    await ctx.resume();
    const dest = ctx.createMediaStreamDestination();
    dest.channelCount = 1; // a phone mic is mono
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(dest);
    // 32 kbps Opus is ample for speech and keeps the committed set small (~40 KB per clip).
    const rec = new MediaRecorder(dest.stream, { mimeType: "audio/webm;codecs=opus", audioBitsPerSecond: 32_000 });
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    const stopped = new Promise<void>((r) => (rec.onstop = () => r()));
    const ended = new Promise<void>((r) => (src.onended = () => r()));
    rec.start();
    src.start();
    await ended;
    await new Promise((r) => setTimeout(r, 150));
    rec.stop();
    await stopped;
    return new Blob(chunks, { type: "audio/webm;codecs=opus" });
  } finally {
    await ctx.close();
  }
}

/** Encodes as 16-bit mono WAV (no real-time wait), for clean TTS phrases sent to the judge. */
export function toWav(buf: AudioBuffer): Uint8Array {
  const d = buf.getChannelData(0);
  const out = new DataView(new ArrayBuffer(44 + d.length * 2));
  const str = (o: number, s: string) => [...s].forEach((ch, i) => out.setUint8(o + i, ch.charCodeAt(0)));
  str(0, "RIFF"); out.setUint32(4, 36 + d.length * 2, true); str(8, "WAVE"); str(12, "fmt ");
  out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 1, true);
  out.setUint32(24, buf.sampleRate, true); out.setUint32(28, buf.sampleRate * 2, true);
  out.setUint16(32, 2, true); out.setUint16(34, 16, true); str(36, "data"); out.setUint32(40, d.length * 2, true);
  for (let i = 0; i < d.length; i++) out.setInt16(44 + i * 2, Math.max(-1, Math.min(1, d[i])) * 0x7fff, true);
  return new Uint8Array(out.buffer);
}
