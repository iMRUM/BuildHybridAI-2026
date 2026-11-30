import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const hub = readFileSync(`${process.cwd()}/src/ui/hub/hub.css`, "utf8");

/** The body of every `@media (max-width: 480px)` block in the file, joined. */
function phoneBlocks(css: string): string {
  const out: string[] = [];
  const re = /@media\s*\(max-width:\s*480px\)\s*\{/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(css))) {
    let depth = 1;
    let i = re.lastIndex;
    for (; i < css.length && depth > 0; i++) {
      if (css[i] === "{") depth++;
      else if (css[i] === "}") depth--;
    }
    out.push(css.slice(re.lastIndex, i - 1));
  }
  return out.join("\n");
}

describe("hub header fits a phone (P97)", () => {
  it("gives the status line its own row and lets the sound chip wrap at 480px and below", () => {
    const phone = phoneBlocks(hub);
    expect(phone).toMatch(/\.hub-statusbar\s*\{[^}]*flex-basis:\s*100%/);
    expect(phone).toMatch(/\.status-sound\s*\{[^}]*white-space:\s*normal/);
  });

  it("gives Turn sound on a 44px tap target on phones without making the chip taller (Impeccable adapt)", () => {
    const phone = phoneBlocks(hub);
    expect(phone).toMatch(/\.status-sound button\.link\s*\{[^}]*min-height:\s*44px/);
    expect(phone).toMatch(/\.status-sound button\.link\s*\{[^}]*margin-block:\s*-7px/);
  });

  it("lets the compact path of light wrap on phones, so long laptop-mode counts do not widen the page (final review)", () => {
    expect(phoneBlocks(hub)).toMatch(/\.path-compact \.path-row\s*\{[^}]*flex-wrap:\s*wrap/);
  });
});
