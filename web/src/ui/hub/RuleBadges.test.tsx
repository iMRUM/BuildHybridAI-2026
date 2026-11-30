import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { CardBadges, Chip } from "./badges";
import { RuleBadges } from "./RuleBadges";

const chip = (ruleId: string, label: string, state: Chip["state"] = "idle", over: Partial<Chip> = {}): Chip => ({
  ruleId,
  label,
  name: `${label} (full name)`,
  severity: "warning",
  state,
  cooldownLeft: null,
  ...over,
});
const ready: CardBadges = { badge: { kind: "ready" }, chips: [chip("cat", "Cat on counter"), chip("fire", "Unattended fire", "idle", { severity: "critical" })] };

describe("RuleBadges", () => {
  it("ready: a polite status badge, then each rule chip with its caption and full name", () => {
    render(<RuleBadges badges={ready} critical={false} />);
    expect(screen.getByRole("status")).toHaveTextContent("Ready");
    const list = screen.getByRole("list", { name: "Rules on this camera" });
    const cat = within(list).getByRole("listitem", { name: "Rule: Cat on counter" });
    expect(cat).toHaveTextContent("Cat on counter");
    expect(cat).toHaveTextContent("rule");
    expect(cat).toHaveAttribute("title", "Cat on counter (full name)");
  });

  it("alert: the badge names the alert; chips say matched or grayed", () => {
    const b: CardBadges = {
      badge: { kind: "alert", severity: "info", label: "Cat on counter" },
      chips: [chip("cat", "Cat on counter", "matched", { severity: "info" }), chip("fire", "Unattended fire", "grayed")],
    };
    render(<RuleBadges badges={b} critical={false} />);
    expect(screen.getByRole("status")).toHaveTextContent("Cat on counter");
    expect(screen.getByRole("listitem", { name: "Rule: Cat on counter, matched" })).toHaveClass("chip-matched");
    expect(screen.getByRole("listitem", { name: "Rule: Unattended fire, grayed" })).toHaveClass("chip-grayed");
  });

  it("checking: the badge says Checking… and the chip says checking", () => {
    render(<RuleBadges badges={{ badge: { kind: "checking" }, chips: [chip("cat", "Cat on counter", "checking")] }} critical={false} />);
    expect(screen.getByRole("status")).toHaveTextContent("Checking…");
    expect(screen.getByRole("listitem", { name: "Rule: Cat on counter, checking" })).toBeInTheDocument();
  });

  it("off: Not watching, with the reason", () => {
    render(<RuleBadges badges={{ badge: { kind: "off", reason: "Offline" }, chips: [chip("cat", "Cat on counter")] }} critical={false} />);
    const s = screen.getByRole("status");
    expect(s).toHaveTextContent("Not watching");
    expect(s).toHaveTextContent("Offline");
  });

  it("critical: no second live announcement (the band already is one)", () => {
    const b: CardBadges = { badge: { kind: "alert", severity: "critical", label: "Unattended fire" }, chips: [chip("fire", "Unattended fire", "matched")] };
    render(<RuleBadges badges={b} critical />);
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getByText("Unattended fire", { selector: ".card-status *" })).toBeInTheDocument();
  });

  it("collapses past the limit into +N more, never hiding what fired; the button shows the rest", () => {
    const chips = [
      chip("fire", "Unattended fire", "matched"),
      chip("a", "Alpha", "grayed"),
      chip("b", "Bravo", "grayed"),
      chip("c", "Charlie", "grayed"),
      chip("d", "Delta", "grayed"),
    ];
    render(<RuleBadges badges={{ badge: { kind: "alert", severity: "critical", label: "Unattended fire" }, chips }} critical={false} maxVisible={2} />);
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(screen.getByRole("listitem", { name: "Rule: Unattended fire, matched" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "+3 more" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(5);
    expect(screen.queryByRole("button", { name: /more/ })).toBeNull();
  });

  it("watches the chip list's width once chips arrive after an empty first render (final review I3)", () => {
    const observed: Element[] = [];
    const Orig = globalThis.ResizeObserver;
    globalThis.ResizeObserver = class {
      observe(el: Element) {
        observed.push(el);
      }
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
    try {
      const { rerender } = render(<RuleBadges badges={{ badge: { kind: "ready" }, chips: [] }} critical={false} />);
      expect(observed).toHaveLength(0);
      rerender(<RuleBadges badges={ready} critical={false} />);
      expect(observed).toContain(screen.getByRole("list", { name: "Rules on this camera" }));
    } finally {
      globalThis.ResizeObserver = Orig;
    }
  });

  it("no rules: just the badge, no empty list", () => {
    render(<RuleBadges badges={{ badge: { kind: "off", reason: "No rules" }, chips: [] }} critical={false} />);
    expect(screen.queryByRole("list")).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("No rules");
  });
});

describe("RuleBadges: cooldown countdown (P106)", () => {
  const card = (chips: Chip[]): CardBadges => ({ badge: { kind: "ready" }, chips });

  it("a matched chip says when it can re-alert, and the label says the same (critique P1, P3)", () => {
    render(<RuleBadges badges={card([chip("cat", "Cat on counter", "matched", { cooldownLeft: 100 })])} critical={false} />);
    const cat = screen.getByRole("listitem", { name: "Rule: Cat on counter, can re-alert in 1 minute 40 seconds" });
    expect(cat).toHaveTextContent("can re-alert in 1:40");
    expect(cat).toHaveClass("chip-matched");
  });

  it("a cooling chip counts down in the same words", () => {
    render(<RuleBadges badges={card([chip("cat", "Cat on counter", "cooling", { cooldownLeft: 70 })])} critical={false} />);
    const cat = screen.getByRole("listitem", { name: "Rule: Cat on counter, can re-alert in 1 minute 10 seconds" });
    expect(cat).toHaveTextContent("can re-alert in 1:10");
    expect(cat).toHaveClass("chip-cooling");
  });

  it("an idle chip keeps its plain caption", () => {
    render(<RuleBadges badges={card([chip("cat", "Cat on counter")])} critical={false} />);
    const cat = screen.getByRole("listitem", { name: "Rule: Cat on counter" });
    expect(cat).toHaveTextContent("rule");
    expect(cat).not.toHaveTextContent("again");
  });

  it("a cooling chip is never folded behind +N more", () => {
    const chips = [chip("fire", "Fire", "matched", { cooldownLeft: 50 }), chip("cat", "Cat", "cooling", { cooldownLeft: 20 }), chip("x", "X"), chip("y", "Y")];
    render(<RuleBadges badges={card(chips)} critical={false} maxVisible={1} />);
    expect(screen.getByRole("listitem", { name: /^Rule: Fire/ })).toBeInTheDocument();
    expect(screen.getByRole("listitem", { name: /^Rule: Cat/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "+2 more" })).toBeInTheDocument();
  });

  it("no live region ticks with the countdown", () => {
    const { container } = render(<RuleBadges badges={card([chip("cat", "Cat on counter", "cooling", { cooldownLeft: 20 })])} critical={false} />);
    expect(container.querySelectorAll("[aria-live]")).toHaveLength(0);
    expect(container.querySelectorAll('[role="status"]')).toHaveLength(1);
  });
});
