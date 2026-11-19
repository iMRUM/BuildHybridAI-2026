// What the phone node asks its camera for (P27). Detection needs detail more than smooth motion:
// 720p at up to 15 fps leaves the encoder bits for resolution, which matters when the stream goes
// through the relay with limited bandwidth.
import type { Camera } from "./signaling";

export function nodeMediaConstraints(camera: Camera): MediaStreamConstraints {
  return {
    video: {
      facingMode: camera === "rear" ? "environment" : "user",
      width: { ideal: 1280 },
      height: { ideal: 720 },
      frameRate: { ideal: 15, max: 15 },
    },
    audio: true,
  };
}
