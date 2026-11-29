import { describe, expect, it } from "vitest";
import { captionChunks, toSrt } from "./captions";

describe("captionChunks", () => {
  const text = "A friend of mine lost their home to a fire that started while nobody was in the room.";
  const c = captionChunks(text, 10, 6);

  it("covers the narration from its start to its end, in order, without gaps", () => {
    expect(c[0].startMs).toBe(10000);
    expect(c[c.length - 1].endMs).toBe(16000);
    for (let i = 1; i < c.length; i++) expect(c[i].startMs).toBe(c[i - 1].endMs);
  });

  it("keeps every word, at most 8 words per chunk", () => {
    expect(c.map((x) => x.text).join(" ")).toBe(text);
    for (const x of c) expect(x.text.split(" ").length).toBeLessThanOrEqual(8);
  });

  it("breaks at sentence ends", () => {
    const two = captionChunks("Try it yourself. No login needed.", 0, 2);
    expect(two.map((x) => x.text)).toEqual(["Try it yourself.", "No login needed."]);
  });
});

describe("toSrt", () => {
  it("writes numbered SRT cues", () => {
    expect(toSrt([{ text: "Hi.", startMs: 1500, endMs: 3000, timestampMs: null, confidence: null }])).toBe("1\n00:00:01,500 --> 00:00:03,000\nHi.\n");
  });
});
