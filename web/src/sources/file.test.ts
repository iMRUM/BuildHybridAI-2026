import { afterEach, describe, expect, it, vi } from "vitest";
import { MIN_CLIP_MS } from "./file";
import { loadManifest, onDemoClipChange, resetDemoClips } from "../demo/clips";
import type { Source } from "../rules/model";
import { createFileSource } from "./file";

const doc = (id: string): Source => ({ id, name: "Cam", room: "Hallway", kind: "file", modalities: ["video"] });

describe("createFileSource", () => {
  it("plays a demo camera's bundled clip with no picked file or binding (blocked storage, reload)", () => {
    expect(createFileSource(doc("demo-hallway"), undefined).status()).not.toBe("needs-input");
  });
  it("still asks for the file for any other camera without one", () => {
    expect(createFileSource(doc("cam-1"), undefined).status()).toBe("needs-input");
  });
  it("P84: a generated-only demo camera is not 'needs-input' before its clips load", () => {
    expect(createFileSource(doc("demo-hillside"), undefined).status()).not.toBe("needs-input");
  });
  it("P84: a demo camera with no clip yet fails to start with a plain reason", async () => {
    const s = createFileSource(doc("demo-lab"), undefined);
    await expect(s.start()).rejects.toThrow("Clips are still being generated");
  });
  it("P84: a demo camera reads its current clip each time it starts (shuffle, then restart)", async () => {
    const played: string[] = [];
    const orig = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      played.push(this.src);
      return Promise.reject(new Error("stop here"));
    };
    try {
      const s = createFileSource(doc("demo-hallway"), undefined);
      await s.start().catch(() => {});
      sessionStorage.setItem("hg.demoClip.demo-hallway", "/demo/other.mp4"); // not listed: falls back to bundled
      await s.start().catch(() => {});
      expect(played).toHaveLength(2);
      expect(played.every((u) => u.endsWith("/demo/fall-hold.mp4"))).toBe(true);
    } finally {
      HTMLMediaElement.prototype.play = orig;
    }
  });

  describe("P87 auto-advance", () => {
    const videos: HTMLVideoElement[] = [];
    let origPlay: typeof HTMLMediaElement.prototype.play;
    const stubMedia = () => {
      origPlay = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
        if (!videos.includes(this as HTMLVideoElement)) videos.push(this as HTMLVideoElement);
        return Promise.resolve();
      };
      (HTMLMediaElement.prototype as unknown as { captureStream: () => MediaStream }).captureStream = () => ({ getVideoTracks: () => [] }) as unknown as MediaStream;
      vi.stubGlobal("MediaStream", class { getTracks() { return []; } });
    };
    /** A looping clip that played to its end and started over: time runs forward, then jumps back. */
    const wrap = (v: HTMLVideoElement) => {
      Object.defineProperty(v, "currentTime", { value: 7.9, configurable: true, writable: true });
      v.dispatchEvent(new Event("timeupdate"));
      Object.defineProperty(v, "currentTime", { value: 0.1, configurable: true, writable: true });
      v.dispatchEvent(new Event("timeupdate"));
    };
    afterEach(() => {
      HTMLMediaElement.prototype.play = origPlay;
      vi.unstubAllGlobals();
      vi.useRealTimers();
      videos.length = 0;
      resetDemoClips();
      sessionStorage.clear();
    });

    it("loops a camera with one clip", async () => {
      stubMedia();
      await createFileSource(doc("demo-hallway"), undefined).start();
      expect(videos[0].loop).toBe(true);
    });

    it("replays a clip that ends before 20 s, then moves on once it has played 20 s", async () => {
      expect(MIN_CLIP_MS).toBe(20_000);
      vi.useFakeTimers();
      stubMedia();
      const changed: string[] = [];
      onDemoClipChange("demo-creek", (u) => changed.push(u));
      await createFileSource(doc("demo-creek"), undefined).start();
      const v = videos[0];
      // Looping keeps the captured track alive: in Chrome an element that reaches its end ends the track.
      expect(v.loop).toBe(true);
      const firstSrc = v.src;
      vi.advanceTimersByTime(8_000);
      wrap(v);
      expect(changed).toEqual([]);
      expect(videos[0].src).toBe(firstSrc);
      vi.advanceTimersByTime(12_500);
      wrap(v);
      expect(changed).toHaveLength(1);
      expect(changed[0]).not.toBe(firstSrc.replace(location.origin, ""));
    });

    it("final review: moves on once clips published after the camera started have arrived", async () => {
      vi.useFakeTimers();
      stubMedia();
      const changed: string[] = [];
      onDemoClipChange("demo-living", (u) => changed.push(u));
      await createFileSource(doc("demo-living"), undefined).start(); // one bundled clip at start
      const v = videos[0];
      await loadManifest(async () => new Response(JSON.stringify({ scenarios: { fire: [{ file: "fire/a.mp4", sec: 15, title: "A" }] } })));
      vi.advanceTimersByTime(21_000);
      wrap(v);
      expect(changed).toHaveLength(1);
    });

    it("final review: a camera that still has one clip keeps looping and never advances", async () => {
      vi.useFakeTimers();
      stubMedia();
      const changed: string[] = [];
      onDemoClipChange("demo-den", (u) => changed.push(u));
      await createFileSource(doc("demo-den"), undefined).start();
      vi.advanceTimersByTime(21_000);
      wrap(videos[0]);
      expect(changed).toEqual([]);
      expect(videos[0].loop).toBe(true);
    });

    it("counts the 20 s from the clip a restart opened (after a shuffle)", async () => {
      vi.useFakeTimers();
      stubMedia();
      const changed: string[] = [];
      onDemoClipChange("demo-creek", (u) => changed.push(u));
      const s = createFileSource(doc("demo-creek"), undefined);
      await s.start();
      vi.advanceTimersByTime(15_000);
      s.stop();
      await s.start(); // the shuffle restart
      vi.advanceTimersByTime(8_000);
      wrap(videos.at(-1)!);
      expect(changed).toEqual([]);
    });
  });
});
