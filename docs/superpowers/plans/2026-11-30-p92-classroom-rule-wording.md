# P92 Classroom rule wording Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The Classroom demo rule fires on-device, by seeding the wording Nano matches.

**Architecture:** Change the classroom rule's `detect` in the demo catalog; extend the seed's stale-text rewrite (today only the P84 creek text) to a per-rule map so households seeded with the old classroom text get the new spec.

**Tech Stack:** TypeScript, Vitest, Firestore (mocked in `seed.test.ts`).

**Spec:** `docs/superpowers/specs/2026-11-30-p92-classroom-rule-wording-design.md`

## Global Constraints

- New text, exact: `A person has collapsed and is lying on the floor` (same as `tools/harness/clips/custom-rules.json` `classroom-collapsed`).
- Old text, exact: `a person collapsed on the classroom floor`.
- Name, label ("Person collapsed"), severity `critical`, actions push, `confirmInCloud: false`: unchanged.
- No router, prompt or card-copy changes.

## Review Focus

- A household whose classroom rule already has the new text gets only `sources` and `label` (no full rewrite each visit). Test in Task 1.
- The creek rewrite keeps working after the map refactor: the existing creek tests in `seed.test.ts` stay green.
- A classroom rule the owner edited to other text is left alone (only exact old text is rewritten). Covered by the "new text" test's shape (any non-stale text takes the sources-only path).

---

### Task 1: Reword the classroom rule and rewrite the old text

**Files:**
- Modify: `web/src/demo/catalog.ts:79` (classroom `detect`)
- Modify: `web/src/demo/seed.ts:26-27,88` (stale-text map)
- Test: `web/src/demo/seed.test.ts`, `web/src/demo/catalog.test.ts`

**Interfaces:**
- Produces: in `seed.ts`, `const STALE_DETECT: Record<string, string>` keyed by rule id (`"demo-creek"` → P84 text, `"demo-classroom"` → old classroom text). Not exported.

- [ ] **Step 1: Write the failing tests** in `seed.test.ts`, next to the creek ones, using the same `oldSeed()` / `docData` helpers:

```ts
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
```

And in `catalog.test.ts`: `expect(DEMO_RULE_GROUPS.classroom.input.detect).toBe("A person has collapsed and is lying on the floor")`.

- [ ] **Step 2: Run to see them fail**

Run: `cd web && npx vitest run src/demo/seed.test.ts src/demo/catalog.test.ts`
Expected: the old-wording test and the catalog test FAIL.

- [ ] **Step 3: Implement**: catalog `detect` → new text, with a one-line comment citing P92's harness runs. In `seed.ts`, replace `P84_CREEK_DETECT` with `STALE_DETECT` (doc comment: P84 creek; P92 classroom, Nano read "classroom floor" as not this floor) and use `snap.data()?.detect === STALE_DETECT[spec.id]` on line 88.

- [ ] **Step 4: Run the demo tests, then the full suite**

Run: `cd web && npx vitest run src/demo && npm test && npm run build`
Expected: all pass (master baseline: 2561 passed plus 1 expected fail), build ok.

- [ ] **Step 5: Commit**

```bash
git add web/src/demo/catalog.ts web/src/demo/seed.ts web/src/demo/seed.test.ts web/src/demo/catalog.test.ts
git commit -m "fix(P92): classroom demo rule wording Nano matches; rewrite the old text"
```

### Task 2 (after landing): hosted check

After `/pick done P92` lands the branch on master and hosting is deployed from master, open the hosted demo as a fresh guest, select only Classroom, and confirm the rule fires within 2 minutes. Record the result in P92's Log.
