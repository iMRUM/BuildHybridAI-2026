import { beforeEach, describe, expect, it, vi } from "vitest";

const existing = new Set<string>();
vi.mock("firebase/firestore", () => ({
  doc: (_db: unknown, path: string) => path,
  getDoc: async (path: string) => ({ exists: () => existing.has(path) }),
}));
vi.mock("../household/household", () => ({ updateSettings: vi.fn(async () => {}) }));
vi.mock("../rules/rulesRepo", () => ({ createCustomRule: vi.fn(async () => "id"), setBuiltinOverride: vi.fn(async () => {}) }));
vi.mock("../rules/sourcesRepo", () => ({ saveSource: vi.fn(async () => "id") }));
vi.mock("../rules/presenceRepo", () => ({ savePresence: vi.fn(async () => {}) }));

import type { Firestore } from "firebase/firestore";
import { updateSettings } from "../household/household";
import { createCustomRule, setBuiltinOverride } from "../rules/rulesRepo";
import { saveSource } from "../rules/sourcesRepo";
import { validateCustomRule } from "../rules/model";
import { DEMO_NEW_RULES, seedDemo } from "./seed";

const db = {} as Firestore;
const H = "households/g1";
const savedIds = () => vi.mocked(saveSource).mock.calls.map((c) => (c[2] as { id: string }).id);
const ruleIds = () => vi.mocked(createCustomRule).mock.calls.map((c) => c[3]);

describe("seedDemo (P84 cameras)", () => {
  beforeEach(() => {
    existing.clear();
    vi.clearAllMocks();
  });

  it("seeds 8 cameras, the marker last, and 5 custom rules", async () => {
    await seedDemo(db, "g1");
    const ids = savedIds();
    expect(ids).toHaveLength(8);
    expect(ids.at(-1)).toBe("demo-living");
    expect(ids).toEqual(expect.arrayContaining(["demo-lab", "demo-classroom", "demo-hillside", "demo-creek"]));
    expect(ruleIds()).toEqual(["demo-cat-counter", "demo-lab", "demo-classroom", "demo-hillside", "demo-creek"]);
  });

  it("writes only Source fields (no clip, scenario or title)", async () => {
    await seedDemo(db, "g1");
    for (const c of vi.mocked(saveSource).mock.calls) {
      expect(Object.keys(c[2] as object).sort()).toEqual(["id", "kind", "modalities", "name", "room"]);
    }
  });

  it("each new rule is valid, watches only its own camera and pushes", () => {
    for (const r of DEMO_NEW_RULES) {
      expect(validateCustomRule(r.input)).toEqual([]);
      expect(r.input.sources).toEqual([r.id]);
      expect(r.input.actions).toContainEqual({ type: "push" });
    }
    expect(DEMO_NEW_RULES.find((r) => r.id === "demo-lab")!.input.actions).toContainEqual({ type: "siren" });
  });

  it("upgrades an old seed with only the new cameras and rules", async () => {
    for (const id of ["demo-living", "demo-counter", "demo-hallway", "demo-nursery"]) existing.add(`${H}/sources/${id}`);
    existing.add(`${H}/rules/demo-cat-counter`);
    await seedDemo(db, "g1");
    expect(savedIds().sort()).toEqual(["demo-classroom", "demo-creek", "demo-hillside", "demo-lab"]);
    expect(ruleIds()).toEqual(["demo-lab", "demo-classroom", "demo-hillside", "demo-creek"]);
    expect(updateSettings).not.toHaveBeenCalled();
    expect(setBuiltinOverride).not.toHaveBeenCalled();
  });

  it("a finished P84 seed writes nothing", async () => {
    for (const id of ["demo-living", "demo-counter", "demo-hallway", "demo-nursery", "demo-lab", "demo-classroom", "demo-hillside", "demo-creek"])
      existing.add(`${H}/sources/${id}`);
    for (const id of ["demo-cat-counter", "demo-lab", "demo-classroom", "demo-hillside", "demo-creek"]) existing.add(`${H}/rules/${id}`);
    await seedDemo(db, "g1");
    expect(saveSource).not.toHaveBeenCalled();
    expect(createCustomRule).not.toHaveBeenCalled();
  });
});
