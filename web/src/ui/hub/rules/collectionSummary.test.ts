import { describe, expect, it } from "vitest";
import { BUILTIN_IDS } from "../../../rules/builtins";
import { COLLECTION_SUMMARY, collectionSummary } from "./collectionSummary";

describe("collection summaries (P88)", () => {
  it("every built-in has a plain one-line summary", () => {
    for (const id of BUILTIN_IDS) {
      const s = COLLECTION_SUMMARY[id];
      expect(s, id).toBeTruthy();
      expect(s.length, id).toBeLessThanOrEqual(90);
      expect(s.endsWith("."), id).toBe(true);
    }
  });
  it("collectionSummary returns the entry", () => {
    expect(collectionSummary("glass-breaking")).toBe("Glass breaking, or a loud crash.");
  });
});
