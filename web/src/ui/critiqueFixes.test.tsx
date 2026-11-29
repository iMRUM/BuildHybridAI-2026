// P43: fixes from the Gemini critique (docs/design/p43/critique-1.json), each verified on the screenshots.
import { readFileSync } from "node:fs";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SoundIndicator } from "./hub/SoundBanners";

const read = (p: string) => readFileSync(`${process.cwd()}/src/${p}`, "utf8");
const styles = read("styles.css");

describe("critique fixes (P43)", () => {
  it("phone header: the account menu button and its items are 44 px targets (P78)", () => {
    const phone = styles.match(/@media \(max-width: 480px\)\s*\{([\s\S]*?)\n\}/)?.[1] ?? "";
    expect(phone).toMatch(/\.menu-button,\s*\.menu-item\s*\{[^}]*min-height:\s*44px/);
  });

  it("the mode picker hides its own change-role link (P89 renamed it)", () => {
    expect(read("ui/shell/Layout.tsx")).toMatch(/pathname !== "\/" && \(/);
    expect(read("ui/shell/Layout.tsx")).toMatch(/Change what this device is/);
  });

  it("empty states are a quiet solid card, not a dashed drop zone", () => {
    const empty = styles.match(/\.state-empty\s*\{([^}]*)\}/)?.[1] ?? "";
    expect(empty).not.toMatch(/dashed/);
    expect(empty).toMatch(/background:\s*var\(--card\)/);
  });

  it("feed attention bars follow the card's rounded corner (inset shadow, not a border)", () => {
    const css = read("ui/alerts/alerts.css");
    expect(css).not.toMatch(/\.alert-row[^{]*\{[^}]*border-left:\s*4px/);
    expect(css).toMatch(/\.alert-row\.open\s*\{[^}]*box-shadow:\s*inset 4px 0 0 var\(--crit-line\)/);
    expect(css).toMatch(/\.alert-row\.sev-warning:not\(\.answered\)\s*\{[^}]*box-shadow:\s*inset 4px 0 0 var\(--warn\)/);
  });

  it("the sound indicator draws its icon, no emoji (red is for danger only)", () => {
    const player = { state: () => "blocked", onState: () => () => {} } as never;
    const { container } = render(<SoundIndicator player={player} />);
    expect(container.textContent).not.toMatch(/[\u{1F507}\u{1F50A}]/u);
    expect(container.querySelector("svg[aria-hidden]")).not.toBeNull();
    expect(container.textContent).toContain("Sound off");
  });

  it("Add a camera: checkboxes keep their native size; the file button matches the buttons", () => {
    const hub = read("ui/hub/hub.css");
    expect(hub).toMatch(/\.add-row input:not\(\[type="checkbox"\]\)/);
    expect(hub).toMatch(/::file-selector-button\s*\{[^}]*background:\s*var\(--card\)/);
  });

  it("first-screen secondary buttons have a visible edge on parchment", () => {
    expect(styles).toMatch(/\.first-screen button:not\(\.primary\)\s*\{[^}]*border-color:\s*color-mix/);
  });

  it("drawer section headings use the serif", () => {
    expect(read("ui/hub/rules/rules.css")).toMatch(/\.rules-group h3\s*\{[^}]*font-family:\s*var\(--font-serif\)/);
  });

  it("pass 2: a switched-off rule's severity is muted, so red stays for live danger", () => {
    expect(read("ui/hub/rules/rules.css")).toMatch(/\.rule-row\.off \.sev\s*\{[^}]*color:\s*var\(--muted\)/);
  });

  it("pass 2: the video URL placeholder fits its field", () => {
    expect(read("ui/hub/AddSourcePanel.tsx")).toMatch(/placeholder="Link to an \.mp4…"/);
  });
});

