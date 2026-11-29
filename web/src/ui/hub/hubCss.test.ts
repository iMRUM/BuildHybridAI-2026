// @vitest-environment node
// P43: hub layout fixes carried from P41, pinned in the stylesheet.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const read = (f: string) => readFileSync(fileURLToPath(new URL(f, import.meta.url)), "utf8");
const css = read("./hub.css");
// P74: the box overlay rules moved to their own file, shared with the alert page.
const boxCss = read("./boxOverlay.css");
const rule = (sel: string, src = css) => {
  const esc = sel.replace(/[.:()[\]>]/g, "\\$&");
  return [...src.matchAll(new RegExp(`(^|\\n)\\s*${esc}\\s*\\{([^}]*)\\}`, "g"))].map((m) => m[2]).join(";");
};

describe("hub.css (P43)", () => {
  it("the Details toggle is a 36 px target", () => {
    expect(rule(".hub-strip-toggle")).toMatch(/min-height:\s*36px/);
  });
  it("a long digest scrolls inside its card instead of spilling", () => {
    const d = rule(".hub-side .digest");
    expect(d).toMatch(/min-height:\s*0/);
    expect(d).toMatch(/overflow-y:\s*auto/);
  });
  it("the P72 box overlay sits over the video and never takes clicks", () => {
    const o = rule(".box-overlay", boxCss);
    expect(o).toMatch(/position:\s*absolute/);
    expect(o).toMatch(/inset:\s*0/);
    expect(o).toMatch(/pointer-events:\s*none/);
    expect(rule(".box", boxCss)).toMatch(/position:\s*absolute/);
    expect(rule(".box-rule", boxCss)).toMatch(/border-color:\s*var\(--crit-line\)/);
  });
  it("a tile's ⋯ menu opens upward, inside the tile, so overflow:hidden never clips it (final review C1)", () => {
    expect(css).toMatch(/\.tile-menu \.menu-list\s*\{[^}]*bottom:\s*calc\(100% \+ var\(--s1\)\)/);
    expect(css).toMatch(/\.tile-menu \.menu-list\s*\{[^}]*top:\s*auto/);
  });
  it("on a narrow tile the name gives way; the identity row never wraps (P78, P91 critique #1)", () => {
    const narrow = css.match(/@container tile-info \(max-width: 420px\)\s*\{([\s\S]*?)\n\}/)?.[1] ?? "";
    expect(narrow).toMatch(/\.tile-title \.tile-name\s*\{[^}]*display:\s*none/);
    expect(css).toMatch(/\.tile-title\s*\{\s*flex-wrap:\s*nowrap/);
  });
  it("grayed chips are muted by colour, never by opacity (P91)", () => {
    expect(rule(".chip-grayed .chip-label", css)).toMatch(/color:\s*var\(--muted\)/);
    expect(css).not.toMatch(/\.chip-grayed[^{]*\{[^}]*opacity/);
  });
  it("the Checking badge does not move: one moving thing on the hub (brief §5, P91)", () => {
    expect(css).not.toMatch(/\.status-checking[^{]*\{[^}]*animation/);
  });
  it("below 680 px the pools stack and the joining lines hide", () => {
    const narrow = css.match(/@media \(max-width: 680px\)\s*\{([\s\S]*?)\n\}/)?.[1] ?? "";
    expect(narrow).toMatch(/\.path-pools\s*\{[^}]*flex-direction:\s*column/);
    expect(narrow).toMatch(/\.path-line\s*\{[^}]*display:\s*none/);
  });
});
