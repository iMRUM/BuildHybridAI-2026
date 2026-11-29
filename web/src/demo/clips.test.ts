import { beforeEach, describe, expect, it } from "vitest";
import { clipsFor, currentClip, demoClipUrl, loadManifest, manifestUrl, resetDemoClips, shuffle } from "./clips";

const MANIFEST = {
  version: 1,
  updated: "2026-11-29T10:00:00Z",
  scenarios: {
    fire: [
      { file: "fire/candle-curtain-84.mp4", sec: 64, title: "Candle curtain" },
      { file: "fire/pan-kitchenette-84.mp4", sec: 64, title: "Pan kitchenette" },
    ],
    creek: [{ file: "creek/footpath-84.mp4", sec: 64, title: "Footpath" }],
    baby: [{ file: "baby/crib-night-84.m4a", sec: 64, title: "Crib night" }],
  },
};
const ok = (body: unknown) => async () => new Response(JSON.stringify(body), { status: 200 });
const objUrl = (rel: string) =>
  `https://firebasestorage.googleapis.com/v0/b/hearthguard-2026.firebasestorage.app/o/${encodeURIComponent(`demo-clips/${rel}`)}?alt=media`;

describe("demo clips (P84)", () => {
  beforeEach(() => {
    resetDemoClips();
    sessionStorage.clear();
  });

  it("reads the manifest from the judged project's public demo-clips folder", () => {
    expect(manifestUrl()).toBe(objUrl("manifest.json"));
  });

  it("falls back to the bundled clip when the manifest fails", async () => {
    await loadManifest(async () => new Response("nope", { status: 403 }));
    expect(clipsFor("demo-living").map((c) => c.url)).toEqual(["/demo/fire-unattended.mp4"]);
    expect(demoClipUrl("demo-living")).toBe("/demo/fire-unattended.mp4");
  });

  it("ignores a manifest that is not valid JSON", async () => {
    await loadManifest(async () => new Response("{oops", { status: 200 }));
    expect(clipsFor("demo-living")).toHaveLength(1);
  });

  it("puts the bundled clip first, then the published ones", async () => {
    await loadManifest(ok(MANIFEST));
    expect(clipsFor("demo-living").map((c) => c.url)).toEqual([
      "/demo/fire-unattended.mp4",
      objUrl("fire/candle-curtain-84.mp4"),
      objUrl("fire/pan-kitchenette-84.mp4"),
    ]);
    expect(clipsFor("demo-nursery").map((c) => c.url)[1]).toBe(objUrl("baby/crib-night-84.m4a"));
  });

  it("new cameras have no clip until the manifest lists one", async () => {
    expect(demoClipUrl("demo-creek")).toBeUndefined();
    await loadManifest(ok(MANIFEST));
    expect(demoClipUrl("demo-creek")).toBe(objUrl("creek/footpath-84.mp4"));
    expect(demoClipUrl("demo-lab")).toBeUndefined();
  });

  it("has nothing for a camera that is not a demo camera", async () => {
    await loadManifest(ok(MANIFEST));
    expect(clipsFor("other")).toEqual([]);
    expect(demoClipUrl("other")).toBeUndefined();
  });

  it("shuffle never repeats the current clip when there are two or more", async () => {
    await loadManifest(ok(MANIFEST));
    let prev = currentClip("demo-living")!.url;
    for (let i = 0; i < 20; i++) {
      const next = shuffle("demo-living")!.url;
      expect(next).not.toBe(prev);
      prev = next;
    }
  });

  it("shuffle with one clip keeps it", async () => {
    await loadManifest(ok(MANIFEST));
    expect(shuffle("demo-creek")!.url).toBe(objUrl("creek/footpath-84.mp4"));
    expect(shuffle("demo-hallway")!.url).toBe("/demo/fall-hold.mp4");
  });

  it("keeps the choice across a reload (sessionStorage)", async () => {
    await loadManifest(ok(MANIFEST));
    const picked = shuffle("demo-living")!.url;
    resetDemoClips();
    await loadManifest(ok(MANIFEST));
    expect(demoClipUrl("demo-living")).toBe(picked);
  });

  it("forgets a stored choice the manifest no longer lists", async () => {
    sessionStorage.setItem("hg.demoClip.demo-living", objUrl("fire/gone-1.mp4"));
    await loadManifest(ok(MANIFEST));
    expect(demoClipUrl("demo-living")).toBe("/demo/fire-unattended.mp4");
  });

  it("fetches the manifest once per page", async () => {
    let n = 0;
    const f = async () => {
      n++;
      return new Response(JSON.stringify(MANIFEST));
    };
    await Promise.all([loadManifest(f), loadManifest(f)]);
    await loadManifest(f);
    expect(n).toBe(1);
  });
});
