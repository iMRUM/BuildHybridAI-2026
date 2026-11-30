import { describe, expect, it } from "vitest";
import { leaks } from "./preflight";

describe("leaks", () => {
  it("finds a redacted word regardless of case", () => {
    expect(leaks("Escalated to IMRY at 10:02", ["imry"])).toEqual(["imry"]);
  });
  it("finds an email address", () => {
    expect(leaks("signed in as a.b@example.com", [])).toEqual(["email address"]);
  });
  it("is clean for display names", () => {
    expect(leaks("Reached Sam. Alex saw it.", ["Imry", "Star Developer"])).toEqual([]);
  });
});
