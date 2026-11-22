// AudioWorklet: forwards channel-0 samples to the main thread in ~20 ms batches. No analysis here
// (spec §4.2 A); moving analysis into the worklet is the planned workers improvement.

declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}
declare function registerProcessor(name: string, ctor: new () => AudioWorkletProcessor): void;
declare const sampleRate: number;

class PcmForwarder extends AudioWorkletProcessor {
  private buf = new Float32Array(Math.ceil(sampleRate / 50) + 128);
  private n = 0;
  private readonly batch = Math.ceil(sampleRate / 50);

  process(inputs: Float32Array[][]): boolean {
    const ch = inputs[0]?.[0];
    if (ch) {
      this.buf.set(ch, this.n);
      this.n += ch.length;
      if (this.n >= this.batch) {
        const out = this.buf.slice(0, this.n);
        this.port.postMessage(out, [out.buffer]);
        this.n = 0;
      }
    }
    return true;
  }
}

registerProcessor("pcm-forwarder", PcmForwarder);
