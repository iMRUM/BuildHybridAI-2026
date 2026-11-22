// @vitest-environment node
// jsdom doesn't compute :focus-visible, so pin the stylesheet rules that keep keyboard focus visible.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("../../styles.css", import.meta.url), "utf8");

describe("keyboard focus stays visible", () => {
  it("no blanket input:focus rule removes the outline", () => {
    expect(css).not.toMatch(/(^|[\s,])input:focus\s*[,{][^}]*outline:\s*none/m);
  });

  it("switches and chip checkboxes have their own focus-visible outline", () => {
    expect(css).toMatch(/input\.switch:focus-visible/);
    expect(css).toMatch(/\.chip:has\(input:focus-visible\)/);
  });
});
