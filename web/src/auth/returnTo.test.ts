import { describe, expect, it } from "vitest";
import { safeReturnTo, signInPath } from "./returnTo";

describe("safeReturnTo", () => {
  it.each(["/node?x=1", "/alerts/h1/e1", "/hub"])("keeps the same-app path %s", (p) => {
    expect(safeReturnTo(p)).toBe(p);
  });

  it.each([
    null,
    undefined,
    "",
    "node",
    "//evil.com",
    "/\\evil.com",
    "https://evil.com",
    "javascript:alert(1)",
    "/signin",
    "/signin?next=/hub",
    "/%E0%A4%A",
    "/\t/evil.com",
    "/\n/evil.com",
    "/\r/evil.com",
  ])("falls back to / for %s", (p) => {
    expect(safeReturnTo(p)).toBe("/");
  });
});

describe("signInPath", () => {
  it("omits next for the mode picker", () => {
    expect(signInPath("/")).toBe("/signin");
  });

  it("encodes the path and query", () => {
    expect(signInPath("/node?x=1")).toBe("/signin?next=%2Fnode%3Fx%3D1");
  });
});
