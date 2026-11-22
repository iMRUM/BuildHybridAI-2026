import { describe, expect, it } from "vitest";
import { safeRunName } from "./saveName";

describe("safeRunName", () => {
  it("accepts a plain JSON file name", () => {
    expect(safeRunName("sweep-2026-11-21T20-00-00Z.json")).toBe("sweep-2026-11-21T20-00-00Z.json");
  });
  it.each(["../x.json", "a/b.json", "x.js", ".json", "a b.json", "%2e%2e.json", ""])("rejects %s", (name) => {
    expect(safeRunName(name)).toBeNull();
  });
});
