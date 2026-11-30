// @vitest-environment node
// P93: jsdom has no layout, so pin the stylesheet rule that keeps focus and scrolling clear of the picker's sticky bar.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("./demo.css", import.meta.url), "utf8");

describe("the picker's sticky bar", () => {
  it("the page scroll stops above the picker's sticky bar", () => {
    expect(css).toMatch(/html:has\(\.demo-picker\)\s*\{[^}]*scroll-padding-bottom:/);
  });

  it("a phone, where the note wraps above the buttons, gets its own padding", () => {
    const phone = css.slice(css.indexOf("@media (max-width: 30rem)"));
    expect(phone).toMatch(/html:has\(\.demo-picker\)\s*\{[^}]*scroll-padding-bottom:/);
  });
});
