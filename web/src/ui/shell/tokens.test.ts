// @vitest-environment node
// The Lamplight visual system (P40): pin the token contract every screen relies on.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const srcDir = fileURLToPath(new URL("../../", import.meta.url));
const publicDir = fileURLToPath(new URL("../../../public/", import.meta.url));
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

  it("Dark mode keeps today's values in both dark blocks (P90)", () => {
    const decls = (start: number) =>
      Object.fromEntries(
        [...css.slice(css.indexOf("{", start) + 1, css.indexOf("}", start)).matchAll(/(--[a-z0-9-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]),
      );
    const today = {
      "--bg": "#1b1510", "--card": "#241c15", "--soft": "#2f251c", "--line": "#3a2e24", "--fg": "#f3e7d3", "--muted": "#b8a690",
      "--accent": "#f2a54a", "--accent-fg": "#1b1510", "--accent-line": "#f2a54a", "--flame": "#ffd27a",
      "--device": "#5fd4c0", "--device-bg": "#12332e", "--cloud": "#93b8ff", "--cloud-bg": "#1b2944",
      "--crit": "#b8321f", "--crit-fg": "#fff6ee", "--crit-line": "#e0533a", "--crit-text": "#ff8a6b",
      "--error": "#f87171", "--warn": "#fbbf24", "--ok": "#4ade80",
      "--warn-bg": "#33270f", "--ok-bg": "#12301f", "--error-bg": "#3a1a14", "--info-bg": "#2f251c",
      "--tile-bg": "#120d0a", "--glow": "rgba(242, 165, 74, 0.2)", "--glow-line": "rgba(242, 165, 74, 0.45)",
      "--shadow-panel": "-12px 0 32px rgba(0, 0, 0, 0.55)",
    };
    expect(decls(css.indexOf(':root[data-theme="dark"]'))).toEqual(today);
    expect(decls(css.indexOf(':root:not([data-theme="light"])'))).toEqual(today);
  });

  it("uses the walnut and parchment palette", () => {
    for (const v of ["--bg: #f6ecd9", "--bg: #1b1510", "--accent: #f2a54a", "--device: #0b6e62", "--crit-text: #ff8a6b"]) {
      expect(css).toContain(v);
    }
  });

  it("fonts are self-hosted with their licences", () => {
    expect(css).toMatch(/@font-face\s*\{[^}]*url\("\/fonts\/Literata\.woff2"\)/);
    expect(css).toMatch(/@font-face\s*\{[^}]*url\("\/fonts\/AtkinsonHyperlegibleNext\.woff2"\)/);
    expect(css).toMatch(/font-display:\s*swap/);
    expect(css).not.toMatch(/fonts\.googleapis|fonts\.gstatic/);
    for (const f of ["Literata.woff2", "AtkinsonHyperlegibleNext.woff2", "OFL-Literata.txt", "OFL-AtkinsonHyperlegibleNext.txt"]) {
      expect(existsSync(join(publicDir, "fonts", f)), f).toBe(true);
    }
  });

  it("the awake glow breathes by opacity only, over 6 s", () => {
    const breathe = css.match(/@keyframes breathe\s*\{([\s\S]*?)\}\s*\}/)?.[1] ?? "";
    expect(breathe).toMatch(/opacity/);
    expect(breathe).not.toMatch(/box-shadow|transform|filter/);
    expect(css).toMatch(/\.awake::after\s*\{[^}]*animation:\s*breathe 6s ease-in-out infinite/);
  });

  it("glow and alarm pulse draw inside their host, so tiles with overflow: hidden still show them", () => {
    const rule = (sel: string) => css.match(new RegExp(`${sel.replace(/[.:]/g, "\\$&")}[^{]*\\{([^}]*)\\}`))?.[1] ?? "";
    const glow = rule(".awake::after, .glow-static::after");
    expect(glow).toMatch(/inset:\s*0/);
    expect(glow).toMatch(/box-shadow:\s*inset[^,;]*,\s*inset/);
    const pulse = rule(".alarm-pulse::after");
    expect(pulse).toMatch(/inset:\s*0/);
    expect(pulse).toMatch(/box-shadow:\s*inset/);
  });

  it("reduced motion keeps the glow, static at full, and stops the alarm pulse", () => {
    const reduced = css.match(/@media \(prefers-reduced-motion: reduce\)\s*\{([\s\S]*?)\n\}/)?.[1] ?? "";
    expect(reduced).toMatch(/\.awake::after[^{]*\{[^}]*animation:\s*none[^}]*opacity:\s*1/);
    expect(reduced).toMatch(/\.alarm-pulse::after[^{]*\{[^}]*animation:\s*none/);
  });

  it("no all-caps labels anywhere (brief §1, P43)", () => {
    for (const f of cssFiles) expect(f.src, f.name).not.toMatch(/text-transform:\s*uppercase/);
  });

  it("never transitions all properties", () => {
    for (const f of cssFiles) expect(f.src, f.name).not.toMatch(/transition:\s*all/);
  });

  it("critical text never uses --crit (a fill) as a text colour", () => {
    for (const f of cssFiles) expect(f.src, f.name).not.toMatch(/(^|[;{\s])color:\s*var\(--crit\)/m);
  });

  it("icons and inline styles never draw with --crit either (P43)", () => {
    for (const f of cssFiles) {
      expect(f.src, f.name).not.toMatch(/(^|[;{\s])(fill|stroke):\s*var\(--crit\)/m);
    }
    for (const f of files.filter((x) => x.name.endsWith(".tsx"))) {
      expect(f.src, f.name).not.toMatch(/(color|fill|stroke)\s*[:=]\s*["'{]*\s*["']?var\(--crit\)/);
    }
  });

  it("transitions only opacity and transform (brief §5, P43)", () => {
    for (const f of cssFiles) {
      for (const m of f.src.matchAll(/transition:\s*([^;]+);/g)) {
        const props = m[1].split(",").map((p) => p.trim().split(/\s+/)[0]);
        expect(props.filter((p) => !["opacity", "transform", "none"].includes(p)), `${f.name}: ${m[0]}`).toEqual([]);
      }
    }
  });

  it("checkboxes and chips draw with --accent-line, which meets 3:1 in light (P43)", () => {
    for (const f of cssFiles) {
      expect(f.src, f.name).not.toMatch(/accent-color:\s*var\(--accent\)/);
    }
    expect(css).not.toMatch(/\.chip:has\(input:checked\)\s*\{[^}]*border-color:\s*var\(--accent\)[;\s]/);
  });
});
