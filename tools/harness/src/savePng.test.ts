import { describe, expect, it } from "vitest";
import { MAX_PNG_BYTES, parsePngName, readBody } from "./savePng";

async function* chunks(n: number, size: number) {
  for (let i = 0; i < n; i++) yield Buffer.alloc(size);
}

describe("parsePngName (P75)", () => {
  it("takes the name from the request path", () => {
    expect(parsePngName("/tree-fire.png")).toBe("tree-fire.png");
    expect(parsePngName("/tree-fire.png?x=1")).toBe("tree-fire.png");
  });

  it("is null for a malformed escape instead of throwing", () => {
    expect(parsePngName("/%E0%A4%A.png")).toBeNull();
  });

  it("is null for unsafe names and a missing url", () => {
    expect(parsePngName("/..%2Fx.png")).toBeNull();
    expect(parsePngName(undefined)).toBeNull();
  });
});

describe("readBody (P75)", () => {
  it("returns the body under the limit", async () => {
    expect((await readBody(chunks(2, 10), 100))?.length).toBe(20);
  });

  it("is null once the body goes over the limit", async () => {
    expect(await readBody(chunks(6, 1024 * 1024), MAX_PNG_BYTES)).toBeNull();
  });

  it("limits PNGs to 5 MB", () => {
    expect(MAX_PNG_BYTES).toBe(5 * 1024 * 1024);
  });
});
