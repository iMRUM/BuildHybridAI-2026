// @vitest-environment node
// P119: the switch's off state must meet WCAG 1.4.11 (3:1). jsdom computes no styles, so pin the
// stylesheet: off is an outlined track (muted ring, muted knob), on is a filled accent-line track.
// The colour pairs themselves are checked in docs/design/contrast-pairs.json by contrast.test.ts.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("../../styles.css", import.meta.url), "utf8");

/** The body of the first rule whose selector is exactly `selector`. */
function rule(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = css.match(new RegExp(`(^|[\\n}])\\s*${escaped}\\s*\\{([^}]*)\\}`));
  if (!m) throw new Error(`no rule for ${selector}`);
  return m[2];
}

describe("switch off state contrast (P119)", () => {
  it("off switch has a 2px muted inset ring", () => {
    const body = rule("input.switch");
    expect(body).toMatch(/box-shadow:\s*inset 0 0 0 2px var\(--muted\)/);
    expect(body).toMatch(/background:\s*var\(--line\)/);
  });

  it("off knob is muted", () => {
    expect(rule("input.switch::after")).toMatch(/background:\s*var\(--muted\)/);
  });

  it("on switch is a filled accent-line track without the ring, white knob", () => {
    const on = rule("input.switch:checked");
    expect(on).toMatch(/background:\s*var\(--accent-line\)/);
    expect(on).toMatch(/box-shadow:\s*none/);
    expect(rule("input.switch:checked::after")).toMatch(/background:\s*#fff\b/);
  });

  it("forced colours (Windows high contrast) keep both states visible in system colours", () => {
    const start = css.indexOf("@media (forced-colors: active)");
    expect(start).toBeGreaterThan(-1);
    const block = css.slice(start, css.indexOf("\n}", start));
    expect(block).toMatch(/input\.switch\s*\{[^}]*forced-color-adjust:\s*none[^}]*box-shadow:\s*inset 0 0 0 2px CanvasText/);
    expect(block).toMatch(/input\.switch::after\s*\{[^}]*background:\s*CanvasText/);
    expect(block).toMatch(/input\.switch:checked\s*\{[^}]*background:\s*Highlight/);
    expect(block).toMatch(/input\.switch:checked::after\s*\{[^}]*background:\s*HighlightText/);
  });
});
