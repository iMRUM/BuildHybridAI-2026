import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BUILTINS } from "../../../rules/builtins";
import { RuleRow } from "./RuleRow";

const fire = BUILTINS.find((r) => r.id === "unattended-fire")!;
const row = (cameras?: "laptop" | "cloud" | "paused") =>
  render(
    <ul>
      <RuleRow rule={fire} sources={[]} uploads={[]} onToggle={async () => {}} onEdit={() => {}} cameras={cameras} />
    </ul>,
  );

describe("RuleRow says where a camera rule runs now (critique 2026-11-28)", () => {
  it("on this laptop, double-checked in the cloud, when Gemini Nano is here", () => {
    row();
    expect(screen.getByText("On this laptop")).toBeInTheDocument();
    expect(screen.getByText("Cloud confirms")).toBeInTheDocument();
  });
  it("never claims the laptop without Gemini Nano", () => {
    const { unmount } = row("paused");
    expect(screen.queryByText("On this laptop")).toBeNull();
    expect(screen.getByText("Paused: no Gemini Nano")).toBeInTheDocument();
    unmount();
    row("cloud");
    expect(screen.queryByText("On this laptop")).toBeNull();
    expect(screen.getByText("In the cloud (no Gemini Nano)")).toBeInTheDocument();
  });
});
