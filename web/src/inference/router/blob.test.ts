import { describe, expect, it } from "vitest";
import { blobToBase64, framesFromBlobs } from "./blob";

describe("blobToBase64", () => {
  it("drops the data: prefix", async () => {
    expect(await blobToBase64(new Blob(["hi"], { type: "text/plain" }))).toBe("aGk=");
  });
});

describe("framesFromBlobs", () => {
  it("spaces atMs 500 ms apart ending at the candidate time", async () => {
    const frames = await framesFromBlobs([new Blob(["a"]), new Blob(["b"]), new Blob(["c"])], 10_000);
    expect(frames.map((f) => f.atMs)).toEqual([9_000, 9_500, 10_000]);
    expect(frames.every((f) => f.mimeType === "image/jpeg")).toBe(true);
    expect(frames[0].data).toBe("YQ==");
  });

  it("returns [] for no blobs", async () => {
    expect(await framesFromBlobs([], 1)).toEqual([]);
  });
});
