import { beforeEach, describe, expect, it, vi } from "vitest";

// A fake household: the set of doc paths that exist. The repo mocks add and remove paths as they write.
const existing = new Set<string>();
const H = "households/g1";
const docData = new Map<string, Record<string, unknown>>();
vi.mock("firebase/firestore", () => ({
  doc: (_db: unknown, path: string) => path,
  getDoc: async (path: string) => ({ exists: () => existing.has(path), data: () => docData.get(path) ?? {} }),
}));
vi.mock("../household/household", () => ({ updateSettings: vi.fn(async () => {}) }));
vi.mock("../rules/rulesRepo", () => ({
  createCustomRule: vi.fn(async (_db: unknown, _hid: string, _input: unknown, id: string) => (existing.add(`households/g1/rules/${id}`), id)),
  updateCustomRule: vi.fn(async () => {}),
  deleteCustomRule: vi.fn(async (_db: unknown, _hid: string, id: string) => void existing.delete(`households/g1/rules/${id}`)),
  setBuiltinOverride: vi.fn(async (_db: unknown, _hid: string, id: string) => void existing.add(`households/g1/rules/${id}`)),
}));
vi.mock("../rules/sourcesRepo", () => ({
  saveSource: vi.fn(async (_db: unknown, _hid: string, s: { id: string }) => (existing.add(`households/g1/sources/${s.id}`), s.id)),
  deleteSource: vi.fn(async (_db: unknown, _hid: string, id: string) => void existing.delete(`households/g1/sources/${id}`)),
  listSources: vi.fn(async () =>
    [...existing].filter((p) => p.startsWith("households/g1/sources/")).map((p) => ({ id: p.split("/").at(-1)!, name: "x", room: "x", kind: "file", modalities: ["video"] })),
  ),
}));
vi.mock("../rules/presenceRepo", () => ({ savePresence: vi.fn(async () => {}) }));

import type { Firestore } from "firebase/firestore";
import { updateSettings } from "../household/household";
import { createCustomRule, deleteCustomRule, setBuiltinOverride, updateCustomRule } from "../rules/rulesRepo";
import { deleteSource, saveSource } from "../rules/sourcesRepo";
import { savePresence } from "../rules/presenceRepo";
import { loadBindings, saveBinding } from "../sources/bindings";
import { DEFAULT_DEMO_SELECTION, DEMO_SOURCES, OWN_CAMERA_ID, ownCameraDoc } from "./catalog";
import { applyDemoSelection, currentDemoSelection, seedDemo } from "./seed";

const db = {} as Firestore;
const savedIds = () => vi.mocked(saveSource).mock.calls.map((c) => (c[2] as { id: string }).id);
const ruleIds = () => vi.mocked(createCustomRule).mock.calls.map((c) => c[3]);
const sourcesOf = (call: unknown[]) => (call[2] as { sources: string[] }).sources;
const EIGHT = ["demo-living", "demo-counter", "demo-hallway", "demo-nursery", "demo-lab", "demo-classroom", "demo-hillside", "demo-creek"];
const has = (p: string) => existing.has(`${H}/${p}`);
const add = (p: string) => existing.add(`${H}/${p}`);

/** A household seeded by P14/P84: the built-in overrides, all eight cameras and their five rules. */
function oldSeed() {
  for (const id of ["unattended-fire", "person-fallen", "baby-crying", "demo-cat-counter", "demo-lab", "demo-classroom", "demo-hillside", "demo-creek"]) add(`rules/${id}`);
  for (const id of EIGHT) add(`sources/${id}`);
}

/** The fakes' own implementations, put back before each test (a failed gated test must not leak its gate). */
const fakes = [saveSource, deleteSource, createCustomRule, updateCustomRule, deleteCustomRule, setBuiltinOverride].map((f) => [f, vi.mocked(f).getMockImplementation()] as const);

describe("applyDemoSelection (P87)", () => {
  beforeEach(() => {
    for (const [f, impl] of fakes) vi.mocked(f).mockImplementation(impl as never);
    existing.clear();
    docData.clear();
    vi.clearAllMocks();
  });

  it("first run with the default selection: settings and presence once, the baby-crying override last, the showcase cameras, the cat and wave rules", async () => {
    await applyDemoSelection(db, "g1", DEFAULT_DEMO_SELECTION);
    expect(updateSettings).toHaveBeenCalledTimes(1);
    expect(savePresence).toHaveBeenCalledTimes(1);
    const overrides = vi.mocked(setBuiltinOverride).mock.calls.map((c) => c[2]);
    expect(overrides.at(-1)).toBe("baby-crying");
    expect(overrides).toEqual(expect.arrayContaining(["unattended-fire", "person-fallen", "fire-attended", "smoke-alarm"]));
    expect(savedIds().sort()).toEqual(["demo-counter", "demo-waves", "demo-waves-calm"]);
    expect(ruleIds().sort()).toEqual(["demo-cat-counter", "demo-waves"]);
    expect(sourcesOf(vi.mocked(createCustomRule).mock.calls[0])).toEqual(["demo-counter"]);
  });

  it("P82: a seed cut off during the built-in overrides finishes on the next run", async () => {
    const real = vi.mocked(setBuiltinOverride).getMockImplementation()!;
    vi.mocked(setBuiltinOverride).mockImplementationOnce(real).mockRejectedValueOnce(new Error("offline"));
    await expect(seedDemo(db, "g1")).rejects.toThrow("offline");
    expect(has("rules/baby-crying")).toBe(false);
    expect(saveSource).not.toHaveBeenCalled();

    await seedDemo(db, "g1");
    expect(has("rules/baby-crying")).toBe(true);
    for (const id of ["unattended-fire", "fire-attended", "person-fallen", "smoke-alarm"]) expect(has(`rules/${id}`)).toBe(true);
    expect(savedIds().sort()).toEqual(["demo-counter", "demo-waves", "demo-waves-calm"]);
    expect(ruleIds().sort()).toEqual(["demo-cat-counter", "demo-waves"]);
    expect(deleteSource).not.toHaveBeenCalled();
  });

  it("P82: a seed cut off between cameras adds only the missing ones on the next run", async () => {
    const real = vi.mocked(saveSource).getMockImplementation()!;
    vi.mocked(saveSource).mockImplementationOnce(real).mockRejectedValueOnce(new Error("offline"));
    await expect(seedDemo(db, "g1")).rejects.toThrow("offline");
    const failed = savedIds()[1];
    vi.mocked(saveSource).mockClear();
    vi.mocked(createCustomRule).mockClear();

    await seedDemo(db, "g1");
    for (const id of ["demo-counter", "demo-waves", "demo-waves-calm"]) expect(has(`sources/${id}`)).toBe(true);
    // P93: the cameras are saved together, so only the one that failed is missing.
    expect(savedIds()).toEqual([failed]);
    expect(createCustomRule).not.toHaveBeenCalled();
    expect(updateSettings).toHaveBeenCalledTimes(1);
    expect(deleteSource).not.toHaveBeenCalled();
  });

  /** A promise and its resolver: a write held until the test opens it. */
  function gate() {
    let open!: () => void;
    const p = new Promise<void>((r) => (open = r));
    return { p, open };
  }

  it("P93: all picked cameras are saved at once", async () => {
    const g = gate();
    const real = vi.mocked(saveSource).getMockImplementation()!;
    let settled = 0;
    vi.mocked(saveSource).mockImplementation(async (...a) => {
      await g.p;
      settled++;
      return real(...a);
    });
    const all = DEMO_SOURCES.map((s) => s.id);
    const done = applyDemoSelection(db, "g1", all);
    try {
      await vi.waitFor(() => expect(saveSource).toHaveBeenCalledTimes(all.length));
      expect(settled).toBe(0);
    } finally {
      g.open(); // never leave the household's apply hanging for the next test
      await done;
    }
  });

  it("P93 final review: a failed write settles the apply only after its sibling writes stop", async () => {
    const g = gate();
    const real = vi.mocked(saveSource).getMockImplementation()!;
    let n = 0;
    vi.mocked(saveSource).mockImplementation(async (...a) => {
      n++;
      if (n === 1) throw new Error("denied");
      await g.p; // a sibling save still in flight
      return real(...a);
    });
    let settled = false;
    const done = applyDemoSelection(db, "g1", ["demo-living", "demo-hallway"]).catch(() => void (settled = true));
    try {
      await vi.waitFor(() => expect(saveSource).toHaveBeenCalledTimes(2));
      await new Promise((r) => setTimeout(r, 5));
      expect(settled).toBe(false);
    } finally {
      g.open();
      await done;
    }
    expect(settled).toBe(true);
  });

  it("P93: rules are all written before any camera is saved", async () => {
    const order: string[] = [];
    type AnyMock = { getMockImplementation(): ((...a: unknown[]) => unknown) | undefined; mockImplementation(f: (...a: unknown[]) => unknown): unknown };
    const wrap = (fn: unknown, tag: string) => {
      const m = fn as AnyMock;
      const real = m.getMockImplementation()!;
      m.mockImplementation((...a) => (order.push(tag), real(...a)));
    };
    wrap(createCustomRule, "rule");
    wrap(updateCustomRule, "rule");
    wrap(saveSource, "camera");
    oldSeed();
    await applyDemoSelection(db, "g1", DEMO_SOURCES.map((s) => s.id));
    expect(order.lastIndexOf("rule")).toBeLessThan(order.indexOf("camera"));
    expect(order).toContain("camera");
  });

  it("P93: the first-run marker is written after the other overrides finish", async () => {
    const g = gate();
    const real = vi.mocked(setBuiltinOverride).getMockImplementation()!;
    vi.mocked(setBuiltinOverride).mockImplementation(async (...a) => {
      if (a[2] !== "baby-crying") await g.p;
      return real(...a);
    });
    const done = seedDemo(db, "g1");
    try {
      await vi.waitFor(() => expect(setBuiltinOverride).toHaveBeenCalledTimes(4));
      await new Promise((r) => setTimeout(r, 5));
      expect(vi.mocked(setBuiltinOverride).mock.calls.map((c) => c[2])).not.toContain("baby-crying");
    } finally {
      g.open();
      await done;
    }
    expect(vi.mocked(setBuiltinOverride).mock.calls.at(-1)?.[2]).toBe("baby-crying");
  });

  it("writes only Source fields for each camera", async () => {
    await applyDemoSelection(db, "g1", ["demo-waves", "demo-smoke"]);
    for (const c of vi.mocked(saveSource).mock.calls) expect(Object.keys(c[2] as object).sort()).toEqual(["id", "kind", "modalities", "name", "room"]);
  });

  it("a contrast pair gets one shared rule watching both cameras", async () => {
    await applyDemoSelection(db, "g1", ["demo-waves", "demo-waves-calm"]);
    expect(ruleIds()).toEqual(["demo-waves"]);
    expect(sourcesOf(vi.mocked(createCustomRule).mock.calls[0])).toEqual(["demo-waves", "demo-waves-calm"]);
  });

  it("dropping one camera of a pair keeps the rule on the other", async () => {
    await applyDemoSelection(db, "g1", ["demo-waves", "demo-waves-calm"]);
    vi.clearAllMocks();
    await applyDemoSelection(db, "g1", ["demo-waves"]);
    expect(deleteSource).toHaveBeenCalledWith(db, "g1", "demo-waves-calm");
    expect(updateCustomRule).toHaveBeenCalledWith(db, "g1", "demo-waves", { sources: ["demo-waves"], label: "Dangerous waves" });
    expect(deleteCustomRule).not.toHaveBeenCalled();
    expect(has("rules/demo-waves")).toBe(true);
  });

  it("dropping both cameras of a pair deletes them and the rule", async () => {
    await applyDemoSelection(db, "g1", ["demo-waves", "demo-waves-calm", "demo-living"]);
    await applyDemoSelection(db, "g1", ["demo-living"]);
    expect(has("sources/demo-waves")).toBe(false);
    expect(has("sources/demo-waves-calm")).toBe(false);
    expect(deleteCustomRule).toHaveBeenCalledWith(db, "g1", "demo-waves");
  });

  it("a pre-P87 household shows its eight cameras, and trimming it writes no settings or overrides it already has", async () => {
    oldSeed();
    expect(await currentDemoSelection(db, "g1")).toEqual(["demo-counter", "demo-living", "demo-hallway", "demo-nursery", "demo-lab", "demo-classroom", "demo-hillside", "demo-creek"]);
    await applyDemoSelection(db, "g1", ["demo-living", "demo-hallway", "demo-counter", "demo-nursery"]);
    expect(updateSettings).not.toHaveBeenCalled();
    expect(savePresence).not.toHaveBeenCalled();
    expect(vi.mocked(setBuiltinOverride).mock.calls.map((c) => c[2]).sort()).toEqual(["fire-attended", "smoke-alarm"]);
    expect(vi.mocked(deleteSource).mock.calls.map((c) => c[2]).sort()).toEqual(["demo-classroom", "demo-creek", "demo-hillside", "demo-lab"]);
    expect(vi.mocked(deleteCustomRule).mock.calls.map((c) => c[2]).sort()).toEqual(["demo-classroom", "demo-creek", "demo-hillside", "demo-lab"]);
    expect(saveSource).not.toHaveBeenCalled();
  });

  it("final review: a P84 creek rule is rewritten with P87's text and cloud confirmation", async () => {
    oldSeed();
    docData.set(`${H}/rules/demo-creek`, { kind: "custom", detect: "water flooding over the creek banks", confirmInCloud: false });
    await applyDemoSelection(db, "g1", ["demo-creek"]);
    const call = vi.mocked(updateCustomRule).mock.calls.find((c) => c[2] === "demo-creek")!;
    expect(call[3]).toMatchObject({
      detect: "Water has flooded the road, or the river has burst its banks",
      confirmInCloud: true,
      sources: ["demo-creek"],
    });
  });

  it("P92: a classroom rule with the old wording is rewritten with the new text", async () => {
    oldSeed();
    docData.set(`${H}/rules/demo-classroom`, { kind: "custom", detect: "a person collapsed on the classroom floor", confirmInCloud: false });
    await applyDemoSelection(db, "g1", ["demo-classroom"]);
    const call = vi.mocked(updateCustomRule).mock.calls.find((c) => c[2] === "demo-classroom")!;
    expect(call[3]).toMatchObject({ detect: "A person has collapsed and is lying on the floor", label: "Person collapsed", sources: ["demo-classroom"] });
  });

  it("P92: a classroom rule with the new wording only gets its sources and label", async () => {
    oldSeed();
    docData.set(`${H}/rules/demo-classroom`, { kind: "custom", detect: "A person has collapsed and is lying on the floor", confirmInCloud: false });
    await applyDemoSelection(db, "g1", ["demo-classroom"]);
    expect(vi.mocked(updateCustomRule).mock.calls.find((c) => c[2] === "demo-classroom")![3]).toEqual({ sources: ["demo-classroom"], label: "Person collapsed" });
  });

  it("P91 final review: Firestore rules that predate short labels never stop the demo (label dropped, rest written)", async () => {
    const noLabel = (input: object) => {
      if ("label" in input) throw new Error("Missing or insufficient permissions.");
    };
    vi.mocked(createCustomRule).mockImplementationOnce(async (_db, _hid, input) => (noLabel(input), "x"));
    await applyDemoSelection(db, "g1", ["demo-waves", "demo-counter"]);
    const created = vi.mocked(createCustomRule).mock.calls.filter((c) => c[3] === "demo-cat-counter" || c[3] === "demo-waves");
    expect(created.some((c) => !("label" in (c[2] as object)))).toBe(true);
    expect(has("sources/demo-waves")).toBe(true);
    expect(has("sources/demo-counter")).toBe(true);

    vi.mocked(updateCustomRule).mockImplementation(async (_db, _hid, _id, patch) => noLabel(patch));
    await applyDemoSelection(db, "g1", ["demo-waves"]);
    expect(updateCustomRule).toHaveBeenCalledWith(db, "g1", "demo-waves", { sources: ["demo-waves"] });
    vi.mocked(updateCustomRule).mockImplementation(async () => {});
  });

  it("final review: a P87 creek rule only gets its sources (and P91 label) updated", async () => {
    oldSeed();
    docData.set(`${H}/rules/demo-creek`, { kind: "custom", detect: "Water has flooded the road, or the river has burst its banks", confirmInCloud: true });
    await applyDemoSelection(db, "g1", ["demo-creek"]);
    expect(vi.mocked(updateCustomRule).mock.calls.find((c) => c[2] === "demo-creek")![3]).toEqual({ sources: ["demo-creek"], label: "Creek flooding" });
  });

  it("retires the calm creek camera from a household that has it (dropped from the picker)", async () => {
    oldSeed();
    add("sources/demo-creek-calm");
    expect(await currentDemoSelection(db, "g1")).not.toContain("demo-creek-calm");
    await applyDemoSelection(db, "g1", ["demo-creek"]);
    expect(deleteSource).toHaveBeenCalledWith(db, "g1", "demo-creek-calm");
    expect(has("sources/demo-creek-calm")).toBe(false);
  });

  it("never touches a camera the guest added themselves", async () => {
    oldSeed();
    add("sources/cam-1");
    await applyDemoSelection(db, "g1", []);
    expect(vi.mocked(deleteSource).mock.calls.map((c) => c[2])).not.toContain("cam-1");
    expect(has("sources/cam-1")).toBe(true);
    expect(await currentDemoSelection(db, "g1")).toEqual([]);
  });

  it("P93: keeps a guest's own camera on a demo rule it updates", async () => {
    oldSeed();
    docData.set(`${H}/rules/demo-cat-counter`, { sources: ["demo-counter", "cam-1"] });
    await applyDemoSelection(db, "g1", DEFAULT_DEMO_SELECTION);
    const cat = vi.mocked(updateCustomRule).mock.calls.find((c) => c[2] === "demo-cat-counter");
    expect((cat?.[3] as { sources: unknown }).sources).toEqual(["cam-1", "demo-counter"]);
  });

  it("P93: unpicking a rule's demo cameras keeps the rule for the guest's camera", async () => {
    oldSeed();
    docData.set(`${H}/rules/demo-cat-counter`, { sources: ["demo-counter", "cam-1"] });
    await applyDemoSelection(db, "g1", []);
    expect(vi.mocked(deleteCustomRule).mock.calls.map((c) => c[2])).not.toContain("demo-cat-counter");
    expect(updateCustomRule).toHaveBeenCalledWith(db, "g1", "demo-cat-counter", { sources: ["cam-1"] });
    expect(has("rules/demo-cat-counter")).toBe(true);
  });

  it("P93: a demo rule set to all cameras stays all and is kept", async () => {
    oldSeed();
    docData.set(`${H}/rules/demo-cat-counter`, { sources: "all" });
    await applyDemoSelection(db, "g1", DEFAULT_DEMO_SELECTION);
    const cat = vi.mocked(updateCustomRule).mock.calls.find((c) => c[2] === "demo-cat-counter");
    expect((cat?.[3] as { sources: unknown }).sources).toBe("all");
    await applyDemoSelection(db, "g1", []);
    expect(vi.mocked(deleteCustomRule).mock.calls.map((c) => c[2])).not.toContain("demo-cat-counter");
    expect(has("rules/demo-cat-counter")).toBe(true);
  });

  it("P93: a rule full of the guest's cameras still fits the 12-camera limit with the picked ones", async () => {
    oldSeed();
    const own = Array.from({ length: 12 }, (_, i) => `cam-${i}`);
    docData.set(`${H}/rules/demo-cat-counter`, { sources: ["demo-counter", ...own] });
    await applyDemoSelection(db, "g1", DEFAULT_DEMO_SELECTION);
    const cat = vi.mocked(updateCustomRule).mock.calls.find((c) => c[2] === "demo-cat-counter");
    expect((cat?.[3] as { sources: unknown }).sources).toEqual([...own.slice(0, 11), "demo-counter"]);
  });

  it("has no selection before any demo was seeded", async () => {
    expect(await currentDemoSelection(db, "g1")).toBeNull();
  });

  it("joins a call already running for the same household", async () => {
    await Promise.all([applyDemoSelection(db, "g1", DEFAULT_DEMO_SELECTION), applyDemoSelection(db, "g1", DEFAULT_DEMO_SELECTION)]);
    expect(updateSettings).toHaveBeenCalledTimes(1);
    expect(savedIds()).toHaveLength(3);
  });

  it("P93: a second apply with a different pick runs after the first, and its pick wins", async () => {
    await Promise.all([
      applyDemoSelection(db, "g1", DEFAULT_DEMO_SELECTION),
      applyDemoSelection(db, "g1", ["demo-lab"]),
      applyDemoSelection(db, "g1", ["demo-hillside"]),
    ]);
    expect(await currentDemoSelection(db, "g1")).toEqual(["demo-hillside"]);
    expect(updateSettings).toHaveBeenCalledTimes(1);
    expect(savedIds()).not.toContain("demo-lab");
  });

  it("P93: a failed run does not stick: the queued pick still runs and later calls start fresh", async () => {
    vi.mocked(saveSource).mockRejectedValueOnce(new Error("offline"));
    const first = applyDemoSelection(db, "g1", ["demo-living"]);
    const second = applyDemoSelection(db, "g1", ["demo-hillside"]);
    await expect(first).rejects.toThrow("offline");
    await expect(second).resolves.toBeUndefined();
    expect(await currentDemoSelection(db, "g1")).toEqual(["demo-hillside"]);
    await expect(applyDemoSelection(db, "g1", ["demo-lab"])).resolves.toBeUndefined();
    expect(await currentDemoSelection(db, "g1")).toEqual(["demo-lab"]);
  });

  it("seedDemo seeds the default selection", async () => {
    await seedDemo(db, "g1");
    expect(savedIds().sort()).toEqual([...DEFAULT_DEMO_SELECTION].sort());
  });
});

describe("the guest's own camera (P125)", () => {
  beforeEach(() => {
    for (const [f, impl] of fakes) vi.mocked(f).mockImplementation(impl as never);
    existing.clear();
    docData.clear();
    vi.clearAllMocks();
    localStorage.clear();
  });

  const ruleSourceLists = () =>
    [...vi.mocked(createCustomRule).mock.calls.map((c) => c[2]), ...vi.mocked(updateCustomRule).mock.calls.map((c) => c[3])].map(
      (input) => (input as { sources?: unknown }).sources,
    );

  it("picked: writes its live local doc, and no demo rule watches it", async () => {
    await applyDemoSelection(db, "g1", [...DEFAULT_DEMO_SELECTION, OWN_CAMERA_ID]);
    expect(vi.mocked(saveSource).mock.calls.map((c) => c[2])).toContainEqual(ownCameraDoc());
    for (const s of ruleSourceLists()) expect(s).not.toContain(OWN_CAMERA_ID);
  });

  it("picked again: does not write its doc a second time", async () => {
    await applyDemoSelection(db, "g1", [OWN_CAMERA_ID]);
    vi.mocked(saveSource).mockClear();
    await applyDemoSelection(db, "g1", [OWN_CAMERA_ID, "demo-waves"]);
    expect(savedIds()).toEqual(["demo-waves"]);
  });

  it("unpicked: deletes its doc and forgets its device on this browser, leaving the clip cameras", async () => {
    await applyDemoSelection(db, "g1", ["demo-waves", OWN_CAMERA_ID]);
    saveBinding(OWN_CAMERA_ID, { videoDeviceId: "cam-a" });
    await applyDemoSelection(db, "g1", ["demo-waves"]);
    expect(deleteSource).toHaveBeenCalledWith(db, "g1", OWN_CAMERA_ID);
    expect(has(`sources/${OWN_CAMERA_ID}`)).toBe(false);
    expect(loadBindings()[OWN_CAMERA_ID]).toBeUndefined();
    expect(has("sources/demo-waves")).toBe(true);
  });

  it("still never touches a camera the guest added through Add a camera", async () => {
    await applyDemoSelection(db, "g1", [OWN_CAMERA_ID]);
    add("sources/g-cam");
    await applyDemoSelection(db, "g1", []);
    expect(has("sources/g-cam")).toBe(true);
  });

  it("is part of the current selection, after the clip cameras", async () => {
    await applyDemoSelection(db, "g1", [OWN_CAMERA_ID, "demo-waves"]);
    expect(await currentDemoSelection(db, "g1")).toEqual(["demo-waves", OWN_CAMERA_ID]);
  });
});
