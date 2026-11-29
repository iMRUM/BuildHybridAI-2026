import { describe, expect, it } from "vitest";
import { MARK_ORDER, validateMarks, type Marks } from "./marks";

const full = (): Marks => Object.fromEntries(MARK_ORDER.map((n, i) => [n, 10 + i * 5])) as Marks;

describe("validateMarks", () => {
  it("accepts a complete, ordered set", () => {
    expect(validateMarks(full())).toEqual([]);
  });

  it("names a missing mark", () => {
    const m: Partial<Marks> = full();
    delete m.catMatch;
    expect(validateMarks(m)).toContain("missing catMatch");
  });

  it("flags a cloud confirmation before the on-device check", () => {
    const m = full();
    m.fireCloud = m.fireOnDevice - 1;
    expect(validateMarks(m).join(" ")).toMatch(/fireCloud.*before.*fireOnDevice/);
  });

  it("allows siren and main alert in either order (both follow the cloud)", () => {
    const m = full();
    [m.siren, m.mainAlert] = [m.mainAlert, m.siren];
    expect(validateMarks(m)).toEqual([]);
  });
});
