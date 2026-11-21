// Spoken phrases travel from hub to phone over the `cmd` data channel (P35):
//   hub → {type:"speak", key}                       phone → played | skipped | blocked | need-audio | error
//   hub → {type:"speak-chunk", key, i, n, data}     phone → ok | error      (only after need-audio)
// `data` is base64 of at most SPEAK_CHUNK_BYTES raw bytes; a clip is a WAV of at most MAX_CLIP_BYTES.

export const SPEAK_CHUNK_BYTES = 16_384;
export const MAX_CLIP_BYTES = 1_048_576;
export const MAX_CHUNKS = Math.ceil(MAX_CLIP_BYTES / SPEAK_CHUNK_BYTES);

export const chunkCount = (bytes: number) => Math.max(1, Math.ceil(bytes / SPEAK_CHUNK_BYTES));

export function toBase64(b: Uint8Array): string {
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}

export function fromBase64(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
