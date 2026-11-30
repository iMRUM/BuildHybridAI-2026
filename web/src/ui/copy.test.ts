// P114: the app is worded for any place you care about. Strings people see on these screens never say
// "household" (the screen is People) and never promise frames stay put without the "unless".
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), "utf8");

describe("P114 copy", () => {
  it.each(["./hub/HubScreen.tsx", "./alerts/AlertsScreen.tsx", "./alerts/AlertDetail.tsx"])("%s loads without saying household", (f) => {
    expect(read(f)).not.toMatch(/Loading household/);
    expect(read(f)).toMatch(/label="Loading…"/);
  });

  it("the rule editor's privacy note keeps the 'unless'", () => {
    const src = read("./hub/rules/CustomEditor.tsx");
    expect(src).not.toMatch(/Frames stay on this laptop\./);
    expect(src).toMatch(/Frames stay on your devices unless something is probably wrong\./);
  });
});
