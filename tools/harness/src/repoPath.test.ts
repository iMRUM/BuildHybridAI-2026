import { describe, expect, it } from "vitest";
import { repoPath } from "./repoPath";

describe("repoPath (P76)", () => {
  it("strips the query and leading slash", () => {
    expect(repoPath("/assets/a.mp4?t=1")).toBe("assets/a.mp4");
  });
  it("decodes escapes", () => {
    expect(repoPath("/assets/a%20b.mp4")).toBe("assets/a b.mp4");
  });
  it("refuses a malformed escape instead of throwing", () => {
    expect(repoPath("/%E0")).toBeNull();
  });
  it("refuses a missing url", () => {
    expect(repoPath(undefined)).toBeNull();
  });
});
