import { describe, expect, it } from "vitest";
import { parseRunName, safeRunName } from "./saveName";

describe("safeRunName", () => {
  it("accepts a plain JSON file name", () => {
    expect(safeRunName("sweep-2026-11-21T20-00-00Z.json")).toBe("sweep-2026-11-21T20-00-00Z.json");
  });
  it.each(["../x.json", "a/b.json", "x.js", ".json", "a b.json", "%2e%2e.json", ""])("rejects %s", (name) => {
    expect(safeRunName(name)).toBeNull();
  });
});

describe("parseRunName (P76)", () => {
  it("strips the query and leading slash", () => {
    expect(parseRunName("/run-1.json?x=1")).toBe("run-1.json");
  });
  it("refuses a malformed escape instead of throwing", () => {
    expect(parseRunName("/%E0.json")).toBeNull();
  });
  it("refuses a missing url and an encoded path part", () => {
    expect(parseRunName(undefined)).toBeNull();
    expect(parseRunName("/..%2Fx.json")).toBeNull();
  });
});
