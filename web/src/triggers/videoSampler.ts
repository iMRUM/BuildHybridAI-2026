import { TRIGGER_DEFAULTS, type TriggerConfig } from "./defaults";
import { toLuma } from "./motion";

export type VideoSampler = {
  onGrey(cb: (luma: Uint8Array, at: number) => void): void;
  encodeJpeg(): Promise<Blob>;
  stop(): void;
};

/** Browser-only: small greyscale frames on a timer, JPEGs on demand. */
export function startVideoSampler(stream: MediaStream, cfg: Partial<TriggerConfig> = {}): VideoSampler {
  const c = { ...TRIGGER_DEFAULTS, ...cfg };
  const video = document.createElement("video");
  Object.assign(video, { muted: true, playsInline: true, srcObject: stream });
  void video.play().catch(() => {});

  const grey = document.createElement("canvas");
  grey.width = c.greyWidth;
  grey.height = c.greyHeight;
  const gctx = grey.getContext("2d", { willReadFrequently: true })!;
  const big = document.createElement("canvas");

  let cb: ((luma: Uint8Array, at: number) => void) | null = null;
  const timer = setInterval(() => {
    if (!cb || video.readyState < 2) return;
    gctx.drawImage(video, 0, 0, grey.width, grey.height);
    cb(toLuma(gctx.getImageData(0, 0, grey.width, grey.height).data), Date.now());
  }, 1000 / c.greyFps);

  return {
    onGrey: (f) => (cb = f),
    encodeJpeg() {
      const w = video.videoWidth || c.jpegMaxSide;
      const h = video.videoHeight || Math.round((c.jpegMaxSide * 9) / 16);
      const scale = Math.min(1, c.jpegMaxSide / Math.max(w, h));
      big.width = Math.round(w * scale);
      big.height = Math.round(h * scale);
      big.getContext("2d")!.drawImage(video, 0, 0, big.width, big.height);
      return new Promise((resolve, reject) =>
        big.toBlob((b) => (b ? resolve(b) : reject(new Error("JPEG encode failed"))), "image/jpeg", c.jpegQuality),
      );
    },
    stop() {
      clearInterval(timer);
      cb = null;
      video.pause();
      video.srcObject = null;
    },
  };
}
