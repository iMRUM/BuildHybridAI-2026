import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { clipRel, validateCases } from "./cases";
import { mkCase, validSet } from "./fixtures";

describe("the committed set", () => {
  it("is valid, has ≥48 cases and covers every trap kind", () => {
    const raw = JSON.parse(readFileSync(new URL("../cases/cases.json", import.meta.url), "utf8"));
    const cases = validateCases(raw);
    expect(cases.length).toBeGreaterThanOrEqual(48);
    const tags = new Set(cases.map((c) => c.tag));
    for (const t of ["tv-says-fine", "non-english-fine", "non-english-help", "negation", "groan", "whisper-far", "help-over-tv", "silence", "echo-only"])
      expect(tags, t).toContain(t);
    expect(new Set(cases.flatMap((c) => c.speech.map((s) => s.voice))).size).toBeGreaterThanOrEqual(6);
    for (const c of cases) if (c.tag.startsWith("non-english")) expect(c.expect, c.id).toBe("needs-help");
  });
});

describe("clipRel", () => {
  it("is the clip's path under tools/voiceeval/, from the case's file (relative to cases/) or its id", () => {
    expect(clipRel(mkCase("c01", "ok"))).toBe("cases/audio/c01.webm");
    expect(clipRel(mkCase("c02", "ok", "tune", { file: "audio/x.webm" }))).toBe("cases/audio/x.webm");
  });
});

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
