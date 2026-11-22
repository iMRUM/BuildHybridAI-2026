import type { Frame } from "../cloud";

const FRAME_SPACING_MS = 500;

/** Base64 of a blob, without the data: prefix. */
export async function blobToBase64(b: Blob): Promise<string> {
  const bytes = new Uint8Array(await b.arrayBuffer());
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/**
 * P07's recentFrames() carry no timestamps; P06 sorts by atMs. Times are synthesized to
 * keep the order: the last frame gets `at`, earlier ones 500 ms apart.
 */
export async function framesFromBlobs(blobs: Blob[], at: number): Promise<Frame[]> {
  const n = blobs.length;
  return Promise.all(
    blobs.map(async (b, i) => ({
      mimeType: "image/jpeg" as const,
      data: await blobToBase64(b),
      atMs: at - (n - 1 - i) * FRAME_SPACING_MS,
    })),
  );
}
