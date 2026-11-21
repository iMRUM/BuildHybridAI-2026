// @vitest-environment node
// The Lamplight visual system (P40): pin the token contract every screen relies on.
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const srcDir = fileURLToPath(new URL("../../", import.meta.url));
const css = readFileSync(join(srcDir, "styles.css"), "utf8");
const files = (readdirSync(srcDir, { recursive: true }) as string[])
  .filter((f) => /\.(css|tsx?)$/.test(f) && !/\.test\.tsx?$/.test(f))
  .map((f) => ({ name: f, src: readFileSync(join(srcDir, f), "utf8") }));
const cssFiles = files.filter((f) => f.name.endsWith(".css"));

describe("Lamplight tokens", () => {
  it("every var(--x) used in web/src is defined in styles.css", () => {
    const defined = new Set([...css.matchAll(/(--[a-z0-9-]+)\s*:/g)].map((m) => m[1]));
    const used = new Set(files.flatMap((f) => [...f.src.matchAll(/var\((--[a-z0-9-]+)/g)].map((m) => m[1])));
    expect([...used].filter((t) => !defined.has(t))).toEqual([]);
  });

  it("dark tokens apply to [data-theme=\"dark\"] and the system dark scheme", () => {
    expect(css).toMatch(/:root\[data-theme="dark"\]/);
    expect(css).toMatch(/prefers-color-scheme:\s*dark\)\s*\{\s*:root:not\(\[data-theme="light"\]\)/);
  });

  it("uses the walnut and parchment palette", () => {
    for (const v of ["--bg: #f6ecd9", "--bg: #1b1510", "--accent: #f2a54a", "--device: #0b6e62", "--crit-text: #ff8a6b"]) {
      expect(css).toContain(v);
    }
  });

  it("critical text never uses --crit (a fill) as a text colour", () => {
    for (const f of cssFiles) expect(f.src, f.name).not.toMatch(/(^|[;{\s])color:\s*var\(--crit\)/m);
  });
});
