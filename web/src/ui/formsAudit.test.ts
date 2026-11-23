// @vitest-environment node
// P43 web-design-guidelines audit, Forms: every text-like field has a meaningful `name` and
// `autoComplete` (off: none of them is a login field, and password managers must not fill them),
// and every placeholder is an example that ends with "…".
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const dir = fileURLToPath(new URL("./", import.meta.url));
const files = (readdirSync(dir, { recursive: true }) as string[])
  .filter((f) => f.endsWith(".tsx") && !f.endsWith(".test.tsx"))
  .map((f) => ({ name: f, src: readFileSync(join(dir, f), "utf8") }));

/** Each <input …>, <textarea …> or <select …> opening tag, with its line. */
function fields(src: string): { tag: string; line: number }[] {
  const out: { tag: string; line: number }[] = [];
  for (const m of src.matchAll(/<(input|textarea|select)\b[\s\S]*?\/?>/g)) {
    out.push({ tag: m[0], line: src.slice(0, m.index).split("\n").length });
  }
  return out;
}

const NON_TEXT = /type="(checkbox|radio|file|range|color|hidden)"/;

describe("forms audit (P43)", () => {
  it("text fields and selects have a name and autoComplete", () => {
    const missing: string[] = [];
    for (const f of files)
      for (const { tag, line } of fields(f.src)) {
        if (NON_TEXT.test(tag)) continue;
        if (!/\bname=/.test(tag) || !/\bautoComplete=/.test(tag)) missing.push(`${f.name}:${line}`);
      }
    expect(missing).toEqual([]);
  });

  it("times are formatted with Intl, never assembled from getHours/getMinutes (Locale)", () => {
    const ts = (readdirSync(dir, { recursive: true }) as string[])
      .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"))
      .map((f) => ({ name: f, src: readFileSync(join(dir, f), "utf8") }));
    const bad = [...files, ...ts].filter((f) => /\.get(Hours|Minutes)\(\)/.test(f.src)).map((f) => f.name);
    expect(bad).toEqual([]);
  });

  it("placeholders end with an ellipsis", () => {
    const bad: string[] = [];
    for (const f of files)
      for (const m of f.src.matchAll(/placeholder="([^"]*)"/g)) if (!m[1].endsWith("…")) bad.push(`${f.name}: ${m[1]}`);
    expect(bad).toEqual([]);
  });
});
