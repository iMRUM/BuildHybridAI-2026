// @vitest-environment node
// P43: hub layout fixes carried from P41, pinned in the stylesheet.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const css = readFileSync(fileURLToPath(new URL("./hub.css", import.meta.url)), "utf8");
const rule = (sel: string) => {
  const esc = sel.replace(/[.:()[\]>]/g, "\\$&");
  return [...css.matchAll(new RegExp(`(^|\\n)\\s*${esc}\\s*\\{([^}]*)\\}`, "g"))].map((m) => m[2]).join(";");
};

describe("hub.css (P43)", () => {
  it("the Details toggle is a 36 px target", () => {
    expect(rule(".hub-strip-toggle")).toMatch(/min-height:\s*36px/);
  });
  it("a long digest scrolls inside the side column instead of spilling", () => {
    const d = rule(".hub-side .digest");
    expect(d).toMatch(/min-height:\s*0/);
    expect(d).toMatch(/overflow-y:\s*auto/);
    expect(d).not.toMatch(/flex:\s*none/);
  });
  it("the P72 box overlay sits over the video and never takes clicks", () => {
    const o = rule(".box-overlay");
    expect(o).toMatch(/position:\s*absolute/);
    expect(o).toMatch(/inset:\s*0/);
    expect(o).toMatch(/pointer-events:\s*none/);
    expect(rule(".box")).toMatch(/position:\s*absolute/);
    expect(rule(".box-rule")).toMatch(/border-color:\s*var\(--crit-line\)/);
  });
  it("below 680 px the pools stack and the joining lines hide", () => {
    const narrow = css.match(/@media \(max-width: 680px\)\s*\{([\s\S]*?)\n\}/)?.[1] ?? "";
    expect(narrow).toMatch(/\.path-pools\s*\{[^}]*flex-direction:\s*column/);
    expect(narrow).toMatch(/\.path-line\s*\{[^}]*display:\s*none/);
  });
});
