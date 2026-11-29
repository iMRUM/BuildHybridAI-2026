// One JPEG from a live source now (P15 "Test on a camera", P85 live example): its stream,
// a one-off sampler, the first decodable frame within 2 s.
import type { LiveSource } from "../sources/types";
import { startVideoSampler } from "./videoSampler";

export type GrabFrame = (source: LiveSource) => Promise<Blob>;

const FIRST_FRAME_MS = 2000;
const NO_PICTURE = "This camera has no picture yet.";

export const grabFrame: GrabFrame = async (source) => {
  const stream = await source.start();
  const sampler = startVideoSampler(stream);
  try {
    // The sampler's own <video> decodes frames; wait until it has one before encoding.
    const ready = new Promise<void>((resolve) => sampler.onGrey(() => resolve()));
    const timeout = new Promise<never>((_, reject) => setTimeout(() => reject(new Error(NO_PICTURE)), FIRST_FRAME_MS));
    await Promise.race([ready, timeout]);
    return await sampler.encodeJpeg();
  } finally {
    sampler.stop();
  }
};
