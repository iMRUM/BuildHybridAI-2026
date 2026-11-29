import { afterEach, describe, expect, it, vi } from "vitest";
import { classifyStreamUrl, isPrivateStreamHost, probeDirect } from "./streamUrl";

describe("isPrivateStreamHost", () => {
  it.each([
    "rtsp://192.168.1.50/s",
    "rtsp://10.1.2.3",
    "rtsp://172.20.0.1",
    "rtsp://127.0.0.1:8554/x",
    "rtsp://[::1]/",
    "rtsp://[fd00::1]/",
    "rtsp://[fe80::1]/",
    "rtsp://cam.local/",
    "rtsp://nvr.lan/x",
    "rtsp://cam.home.arpa/x",
    "rtsp://nvr/",
    "rtsp://localhost:8554/x",
    "rtsp://100.64.0.1/",
    "rtsp://169.254.1.1/",
    "rtsp://u:p@ss@h/1",
  ])("%s is on a home network", (url) => {
    expect(isPrivateStreamHost(url)).toBe(true);
  });

  it.each(["rtsp://rtsp.rtsplink.com/live/people", "rtsp://8.8.8.8/", "rtsp://172.32.0.1/", "rtmp://live.example.com/app/key", "https://cdn.example/x.m3u8"])(
    "%s is public",
    (url) => {
      expect(isPrivateStreamHost(url)).toBe(false);
    },
  );
});

const BAD = "give an rtsp://, rtmp:// or http(s):// stream URL";

describe("classifyStreamUrl", () => {
  it.each([
    "rtsp://cam/1",
    "rtsps://cam/1",
    "rtmp://127.0.0.1:1935/x",
    "rtmps://h/x",
    "http://h/live.flv",
    "http://h/video.mjpg",
    "http://h/mjpeg/stream",
    "http://h/axis-cgi/mjpg/video.cgi",
    "http://h/whatever",
  ])("relays %s", (url) => {
    expect(classifyStreamUrl(url)).toBe("relay");
  });

  it.each([
    "https://h/live/index.m3u8",
    "http://127.0.0.1:8088/live.m3u8?token=a",
    "https://h/clip.mp4",
    "https://h/clip.webm",
    "HTTPS://H/A.M3U8",
    "  https://h/clip.mp4  ",
  ])("tries %s directly first", (url) => {
    expect(classifyStreamUrl(url)).toBe("direct-candidate");
  });

  it("checks the path, not the query, for the extension", () => {
    expect(classifyStreamUrl("http://h/play?file=a.m3u8")).toBe("relay");
  });

  it.each(["", "   ", "cam.local/stream", "ftp://h/x", "javascript:alert(1)"])("refuses %j", (url) => {
    expect(() => classifyStreamUrl(url)).toThrow(BAD);
  });
});

class FakeVideo extends EventTarget {
  src = "";
  crossOrigin: string | null = null;
  muted = false;
  removed = false;
  paused = true;
  attrSrcRemoved = false;
  seenAtPlay: { crossOrigin: string | null; muted: boolean } | null = null;
  constructor(
    private readonly playImpl: () => Promise<void>,
    private readonly videoTracks = 1,
  ) {
    super();
  }
  play() {
    this.seenAtPlay = { crossOrigin: this.crossOrigin, muted: this.muted };
    return this.playImpl();
  }
  pause() {
    this.paused = true;
  }
  removeAttribute(name: string) {
    if (name === "src") this.attrSrcRemoved = true;
  }
  load() {}
  remove() {
    this.removed = true;
  }
  captureStream() {
    return { getVideoTracks: () => Array.from({ length: this.videoTracks }, () => ({ stop() {} })), getTracks: () => [] };
  }
}

const asVideo = (v: FakeVideo) => v as unknown as HTMLVideoElement;

describe("probeDirect", () => {
  afterEach(() => vi.useRealTimers());

  it("resolves true when it plays and captureStream has a video track", async () => {
    const v = new FakeVideo(() => Promise.resolve());
    expect(await probeDirect("https://h/a.m3u8", { createVideo: () => asVideo(v) })).toBe(true);
  });

  it("resolves false when play() rejects (CORS or codec)", async () => {
    const v = new FakeVideo(() => Promise.reject(new Error("NotSupportedError")));
    expect(await probeDirect("https://h/a.m3u8", { createVideo: () => asVideo(v) })).toBe(false);
  });

  it("resolves false when captureStream has no video track", async () => {
    const v = new FakeVideo(() => Promise.resolve(), 0);
    expect(await probeDirect("https://h/a.mp4", { createVideo: () => asVideo(v) })).toBe(false);
  });

  it("resolves false after timeoutMs when play() never settles", async () => {
    vi.useFakeTimers();
    const v = new FakeVideo(() => new Promise<void>(() => {}));
    const p = probeDirect("https://h/a.m3u8", { createVideo: () => asVideo(v), timeoutMs: 50 });
    await vi.advanceTimersByTimeAsync(60);
    expect(await p).toBe(false);
    expect(v.removed).toBe(true);
  });

  it("removes the element and clears src in every case", async () => {
    for (const play of [() => Promise.resolve(), () => Promise.reject(new Error("x"))]) {
      const v = new FakeVideo(play);
      await probeDirect("https://h/a.mp4", { createVideo: () => asVideo(v) });
      expect(v.removed).toBe(true);
      expect(v.attrSrcRemoved).toBe(true);
    }
  });

  it("sets crossOrigin anonymous and muted before playing", async () => {
    const v = new FakeVideo(() => Promise.resolve());
    await probeDirect("https://h/a.mp4", { createVideo: () => asVideo(v) });
    expect(v.seenAtPlay).toEqual({ crossOrigin: "anonymous", muted: true });
  });
});
