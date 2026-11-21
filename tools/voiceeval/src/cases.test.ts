import { describe, expect, it } from "vitest";
import { validateCases } from "./cases";
import { mkCase, validSet } from "./fixtures";

describe("validateCases", () => {
  it("accepts 36 tune and 12 holdout cases, balanced by outcome", () => {
    expect(validateCases(validSet())).toHaveLength(48);
  });

  it("rejects a duplicate id", () => {
    const s = validSet();
    s[1] = { ...s[1], id: s[0].id };
    expect(() => validateCases(s)).toThrow(/duplicate id/);
  });

  it("rejects ok as an also-acceptable outcome", () => {
    const s = validSet();
    s.push(mkCase("x", "no-answer", "tune", { alsoAcceptable: ["ok"] }));
    expect(() => validateCases(s)).toThrow(/alsoAcceptable/);
  });

  it("rejects also-acceptable on a case that expects ok", () => {
    const s = validSet();
    s.push(mkCase("y", "ok", "tune", { alsoAcceptable: ["needs-help"] }));
    expect(() => validateCases(s)).toThrow(/alsoAcceptable/);
  });

  it("rejects fewer than 10 ok tune cases", () => {
    const s = validSet().filter((c) => !(c.split === "tune" && c.expect === "ok")).concat(
      Array.from({ length: 9 }, (_, i) => mkCase(`ok${i}`, "ok")),
    );
    expect(() => validateCases(s)).toThrow(/tune: ok 9/);
  });

  it("rejects a non-array or a bad outcome", () => {
    expect(() => validateCases({})).toThrow();
    const s = validSet() as unknown[];
    s.push({ ...mkCase("z", "ok"), expect: "fine" });
    expect(() => validateCases(s)).toThrow(/expect/);
  });
});
