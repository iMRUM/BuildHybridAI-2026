import workletUrl from "./pcm-forwarder.worklet.ts?worker&url";
import { TRIGGER_DEFAULTS } from "./defaults";
import { downsample, type DownsampleState } from "./pcmRing";

export type AudioSampler = {
  onPcm(cb: (samples16k: Float32Array, endAt: number) => void): void;
  stop(): void;
};

/** Browser-only: contiguous mic samples via a forwarding AudioWorklet, downsampled to 16 kHz. */
export async function startAudioSampler(stream: MediaStream): Promise<AudioSampler> {
  const ctx = new AudioContext();
  await ctx.audioWorklet.addModule(workletUrl);
  const src = ctx.createMediaStreamSource(stream);
  const node = new AudioWorkletNode(ctx, "pcm-forwarder");
  src.connect(node); // not connected to the speakers
  if (ctx.state === "suspended") await ctx.resume().catch(() => {});

  let cb: ((s: Float32Array, at: number) => void) | null = null;
  let state: DownsampleState | undefined;
  node.port.onmessage = (e: MessageEvent<Float32Array>) => {
    const r = downsample(e.data, ctx.sampleRate, TRIGGER_DEFAULTS.pcmRate, state);
    state = r.state;
    cb?.(r.out, Date.now());
  };

  return {
    onPcm: (f) => (cb = f),
    stop() {
      cb = null;
      node.port.onmessage = null;
      src.disconnect();
      node.disconnect();
      void ctx.close();
    },
  };
}
