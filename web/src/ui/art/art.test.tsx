import { readFileSync } from "node:fs";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Empty } from "../shell/states";
import { EmptyAlertsArt, EmptyEventsArt, JoinArt } from "./lineArt";
import { EmptyHubPicture, FirstScreenPicture } from "./pictures";

const src = (p: string) => readFileSync(`${process.cwd()}/src/ui/${p}`, "utf8");

describe("generated art (P43)", () => {
  it.each([
    ["EmptyAlertsArt", EmptyAlertsArt],
    ["EmptyEventsArt", EmptyEventsArt],
    ["JoinArt", JoinArt],
  ])("%s is decorative line art in currentColor", (_n, Art) => {
    const { container } = render(<Art />);
    const svg = container.querySelector("svg")!;
    expect(svg.getAttribute("aria-hidden")).toBe("true");
    expect(svg.getAttribute("viewBox")).toBe("0 0 160 120");
    expect(svg.getAttribute("stroke")).toBe("currentColor");
    expect(container.querySelector("text, script, image, foreignObject")).toBeNull();
  });

  it.each([
    ["FirstScreenPicture", FirstScreenPicture, "/art/first-screen.webp"],
    ["EmptyHubPicture", EmptyHubPicture, "/art/empty-hub.webp"],
  ])("%s is a decorative, sized picture", (_n, Pic, url) => {
    const { container } = render(<Pic />);
    const img = container.querySelector("img")!;
    expect(img.getAttribute("src")).toBe(url);
    expect(img.getAttribute("alt")).toBe("");
    expect(img.getAttribute("width")).toBe("1600");
    expect(img.getAttribute("height")).toBe("900");
    expect(img.getAttribute("decoding")).toBe("async");
  });

  it("Empty shows art above its title, hidden from assistive tech", () => {
    const { container } = render(<Empty title="No alerts yet." art={<EmptyAlertsArt />} />);
    const art = container.querySelector(".state-art")!;
    expect(art.getAttribute("aria-hidden")).toBe("true");
    expect(art.nextElementSibling?.textContent).toBe("No alerts yet.");
  });

  it("each screen uses its art", () => {
    expect(src("alerts/AlertsScreen.tsx")).toMatch(/art=\{<EmptyAlertsArt \/>\}/);
    expect(src("hub/EventTimeline.tsx")).toMatch(/art=\{<EmptyEventsArt \/>\}/);
    expect(src("household/JoinScreen.tsx")).toMatch(/<JoinArt \/>/);
    expect(src("shell/ModePicker.tsx")).toMatch(/<FirstScreenPicture className="modes-picture" \/>/);
    expect(src("../auth/SignIn.tsx")).toMatch(/<PaintedScreen>/);
    expect(src("shell/PaintedScreen.tsx")).toMatch(/<FirstScreenPicture className="painted-picture" \/>/);
    expect(src("hub/HubScreen.tsx")).toMatch(/art=\{<EmptyHubPicture \/>\}/);
  });

  it("the hub and the node never play UI sounds", () => {
    for (const f of ["hub/HubScreen.tsx", "node/NodeScreen.tsx"]) expect(src(f)).not.toMatch(/uiSounds/);
  });

  it("ships the picked files", () => {
    for (const f of ["art/first-screen.webp", "art/empty-hub.webp", "sounds/ui/seen-it.mp3", "sounds/ui/phone-joined.mp3"]) {
      expect(() => readFileSync(`${process.cwd()}/public/${f}`)).not.toThrow();
    }
  });

  it("hand critique: the mode picker's picture stays off phones, the art lines up with its text", () => {
    const css = readFileSync(`${process.cwd()}/src/styles.css`, "utf8");
    expect(css).toMatch(/\.modes-picture\s*\{[^}]*display:\s*none/);
    expect(css).toMatch(/@media \(min-width: 700px\)\s*\{\s*\.modes-picture\s*\{[^}]*display:\s*block/);
    expect(css).toMatch(/\.state-art\s*\{[^}]*justify-content:\s*flex-start/);
    expect(src("shell/ModePicker.tsx")).toMatch(/<FirstScreenPicture className="modes-picture" \/>/);
  });

  it("hand critique: the UI sounds switch sits at the foot of the alerts screen, not above the feed", () => {
    const a = src("alerts/AlertsScreen.tsx");
    expect(a.indexOf("<UiSoundsSwitch />")).toBeGreaterThan(a.indexOf('art={<EmptyAlertsArt />}'));
  });
});

