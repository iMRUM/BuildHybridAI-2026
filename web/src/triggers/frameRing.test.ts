import { describe, expect, it } from "vitest";
import { FrameRing } from "./frameRing";

const jpeg = (n: number) => new Blob([String(n)], { type: "image/jpeg" });
const text = (blobs: Blob[]) => Promise.all(blobs.map((b) => b.text()));

describe("FrameRing", () => {
  it("keeps the newest 6 and returns the most recent oldest-first", async () => {
    const r = new FrameRing();
    for (let i = 0; i < 8; i++) r.push(jpeg(i), i * 500);
    expect(await text(r.recent(10))).toEqual(["2", "3", "4", "5", "6", "7"]);
    expect(await text(r.recent(5))).toEqual(["3", "4", "5", "6", "7"]);
  });

  it("drops frames older than 6 s", async () => {
    const r = new FrameRing();
    r.push(jpeg(0), 0);
    r.push(jpeg(1), 1000);
    r.push(jpeg(2), 7000);
    expect(await text(r.recent(5))).toEqual(["1", "2"]);
  });

  it("can stop at a time", async () => {
    const r = new FrameRing();
    for (let i = 0; i < 4; i++) r.push(jpeg(i), i * 1000);
    expect(await text(r.recent(5, 2000))).toEqual(["0", "1", "2"]);
  });

  it("nearest picks the frame closest to the time", async () => {
    const r = new FrameRing();
    expect(r.nearest(1000)).toBeNull();
    r.push(new Blob(["a"]), 1000);
    r.push(new Blob(["b"]), 2000);
    r.push(new Blob(["c"]), 3000);
    expect(await r.nearest(2100)!.text()).toBe("b");
    expect(await r.nearest(2500)!.text()).toBe("b"); // a tie goes to the earlier frame
    expect(await r.nearest(9000)!.text()).toBe("c");
    expect(await r.nearest(0)!.text()).toBe("a");
  });

  it("nearest returns null when every frame is older than the ring's max age from the time", () => {
    const r = new FrameRing(6, 6000);
    r.push(new Blob(["old"]), 1000);
    expect(r.nearest(6999)).not.toBeNull();
    expect(r.nearest(7001)).toBeNull(); // camera stalled: an old frame must not pose as the moment of the sound
  });
});
