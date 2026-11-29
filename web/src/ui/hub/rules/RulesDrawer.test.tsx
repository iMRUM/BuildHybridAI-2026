import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { BUILTINS } from "../../../rules/builtins";
import type { CustomRule, Rule, Source } from "../../../rules/model";
import { RulesDrawer } from "./RulesDrawer";
import type { RulesRepo } from "./rulesRepoPort";
import type { RulesState } from "./useRules";

vi.mock("../../../firebase/app", () => ({ db: {}, app: {} }));

const cam: Source = { id: "s1", name: "Kitchen cam", room: "Kitchen", kind: "local", modalities: ["video"] };
const cat: CustomRule = {
  id: "c1",
  kind: "custom",
  name: "Cat on the counter",
  modality: "visual",
  detect: "A cat on the kitchen counter",
  sources: ["s1"],
  severity: "info",
  actions: [{ type: "sound", sound: "bark", on: "detecting" }],
  cooldownSec: 30,
  confirmInCloud: false,
  enabled: true,
};

function repo(over: Partial<RulesRepo> = {}): RulesRepo {
  return {
    setBuiltinOverride: vi.fn(async () => {}),
    resetBuiltinOverride: vi.fn(async () => {}),
    createCustomRule: vi.fn(async () => "new"),
    updateCustomRule: vi.fn(async () => {}),
    deleteCustomRule: vi.fn(async () => {}),
    ...over,
  };
}

function renderDrawer(state: RulesState, r: RulesRepo = repo(), onClose = vi.fn()) {
  render(
    <RulesDrawer
      state={state}
      repo={r}
      sources={[cam]}
      liveSources={[]}
      uploads={[]}
      nano={{ state: "available" }}
      onClose={onClose}
    />,
  );
  return { r, onClose };
}

const ready = (rules: Rule[]): RulesState => ({ status: "ready", rules });

// The collection ships with stove, glass breaking and calling for help off (builtins.ts).
const allOn: Rule[] = BUILTINS.map((b) => ({ ...b, enabled: true }));
const off = (id: string): Rule[] => allOn.map((b) => (b.id === id ? { ...b, enabled: false } : b));

describe("RulesDrawer list (P78: one list, the rules collection)", () => {
  it("shows one list, Your rules: collection rules this home uses and custom ones, tagged", () => {
    renderDrawer(ready([...off("stove-left-on"), cat]));
    expect(screen.queryByText("Built-in")).toBeNull();
    expect(screen.queryByRole("region", { name: "Rules collection" })).toBeNull();
    const mine = screen.getByRole("region", { name: "Your rules" });
    expect(within(mine).getByText("Unattended fire")).toBeInTheDocument();
    expect(within(mine).queryByText("Stove left on")).toBeNull();
    const catRow = within(mine).getByText("Cat on the counter").closest("li")!;
    expect(within(catRow).getByText("custom")).toBeInTheDocument();
    expect(within(catRow).getByText("Kitchen cam")).toBeInTheDocument();
    expect(within(catRow).getByText("sound: bark on detecting device")).toBeInTheDocument();
  });

  it("says where each rule is decided with the meaning colours", () => {
    renderDrawer(ready([...BUILTINS, cat]));
    const row = (name: string) => screen.getByText(name, { selector: ".rule-name span" }).closest("li")!;
    expect(within(row("Unattended fire")).getByText("On this laptop")).toHaveClass("where-device");
    expect(within(row("Unattended fire")).getByText("Cloud confirms")).toHaveClass("where-cloud");
    expect(within(row("Cat on the counter")).getByText("On this laptop")).toBeInTheDocument();
    expect(within(row("Cat on the counter")).queryByText("Cloud confirms")).toBeNull();
    expect(within(row("Baby crying")).getByText("Cloud (sound)")).toHaveClass("where-cloud");
  });

  it("+ New rule opens on Custom, first, with the box focused, even with unused collection rules (P88)", () => {
    renderDrawer(ready([...off("stove-left-on"), cat]));
    fireEvent.click(screen.getByRole("button", { name: "+ New rule" }));
    const radios = screen.getAllByRole("radio").filter((r) => (r as HTMLInputElement).name === "newRuleKind");
    expect(radios.map((r) => r.closest("label")!.textContent!.trim())).toEqual(["Custom", "From the rules collection"]);
    expect(screen.getByRole("radio", { name: "Custom" })).toBeChecked();
    expect(document.getElementById("rule-describe")).toHaveFocus();
  });

  it("the collection tab lists unused rules with a summary; Add returns to the list with Added (P88)", async () => {
    const { r } = renderDrawer(ready([...off("stove-left-on"), cat]));
    fireEvent.click(screen.getByRole("button", { name: "+ New rule" }));
    fireEvent.click(screen.getByRole("radio", { name: "From the rules collection" }));
    const picker = screen.getByRole("list", { name: "Rules collection" });
    expect(within(picker).getAllByRole("listitem")).toHaveLength(1);
    expect(picker).toHaveTextContent("A stove burner is on and nobody has been in the room for a while.");
    fireEvent.click(within(picker).getByRole("button", { name: "Add Stove left on" }));
    await waitFor(() => expect(r.setBuiltinOverride).toHaveBeenCalledWith("stove-left-on", { enabled: true }));
    expect(await screen.findByText("Added Stove left on.")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Your rules" })).toBeInTheDocument();
  });

  it("Surprise me → Add returns with Added, and the added rule is never offered again (P88)", async () => {
    const r = repo();
    const props = { repo: r, sources: [cam], liveSources: [], uploads: [], nano: { state: "available" } as const, onClose: vi.fn() };
    const { rerender } = render(<RulesDrawer state={ready([...off("stove-left-on"), cat])} {...props} />);
    fireEvent.click(screen.getByRole("button", { name: "+ New rule" }));
    fireEvent.click(screen.getByRole("button", { name: "Surprise me" }));
    fireEvent.click(screen.getByRole("button", { name: "Add rule" }));
    expect(await screen.findByText("Added Stove left on.")).toBeInTheDocument();
    rerender(<RulesDrawer state={ready(allOn.concat(cat))} {...props} />);
    fireEvent.click(screen.getByRole("button", { name: "+ New rule" }));
    expect(screen.getByRole("button", { name: "Surprise me" })).toBeDisabled();
  });

  it("a slow Add does not pull the user out of what they moved on to (review I3)", async () => {
    let done!: () => void;
    const r = repo({ setBuiltinOverride: vi.fn(() => new Promise<void>((res) => (done = res))) });
    render(<RulesDrawer state={ready([...off("stove-left-on"), cat])} repo={r} sources={[cam]} liveSources={[]} uploads={[]} nano={{ state: "available" }} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "+ New rule" }));
    fireEvent.click(screen.getByRole("radio", { name: "From the rules collection" }));
    fireEvent.click(screen.getByRole("button", { name: "Add Stove left on" }));
    fireEvent.click(screen.getByRole("radio", { name: "Custom" }));
    fireEvent.change(document.getElementById("rule-describe")!, { target: { value: "a dog on the sofa" } });
    await act(async () => done());
    expect(document.getElementById("rule-describe")).toHaveValue("a dog on the sofa");
    expect(screen.queryByText("Added Stove left on.")).toBeNull();
  });

  it("with the whole collection in use, the Custom tab says so once, by Surprise me", () => {
    renderDrawer(ready(allOn));
    fireEvent.click(screen.getByRole("button", { name: "+ New rule" }));
    expect(screen.getByRole("radio", { name: "Custom" })).toBeChecked();
    expect(screen.getAllByText("Every rule in the collection is already in use.")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Surprise me" })).toBeDisabled();
  });

  it("Cancel with typed text asks first; an untouched Cancel leaves at once (P88)", () => {
    renderDrawer(ready([...BUILTINS, cat]));
    fireEvent.click(screen.getByRole("button", { name: "+ New rule" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("region", { name: "Your rules" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "+ New rule" }));
    fireEvent.change(document.getElementById("rule-describe")!, { target: { value: "a dog on the sofa" } });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Discard your changes?");
    fireEvent.click(screen.getByRole("button", { name: "Discard changes" }));
    expect(screen.getByRole("region", { name: "Your rules" })).toBeInTheDocument();
  });

  it("a new custom rule's box shows the live example (P85)", async () => {
    const liveExample = vi.fn(async () => ({ sourceName: "Kitchen cam", scene: "A mug" }));
    render(<RulesDrawer state={ready(allOn)} repo={repo()} sources={[cam]} liveSources={[]} uploads={[]} nano={{ state: "available" }} liveExample={liveExample} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "+ New rule" }));
    await waitFor(() => expect(document.getElementById("rule-describe")).toHaveAttribute("placeholder", "A mug"));
  });

  it("with no rules at all, the list offers New rule", () => {
    renderDrawer(ready(BUILTINS.map((b) => ({ ...b, enabled: false }))));
    const mine = screen.getByRole("region", { name: "Your rules" });
    expect(within(mine).getByText("No rules yet")).toBeInTheDocument();
    fireEvent.click(within(mine).getByRole("button", { name: "New rule" }));
    expect(screen.getByRole("radio", { name: "Custom" })).toBeChecked();
  });

  it("clicking a rule's row opens its editor", () => {
    renderDrawer(ready([...BUILTINS, cat]));
    fireEvent.click(screen.getByRole("button", { name: "Edit Cat on the counter" }));
    expect(screen.getByRole("heading", { name: "Cat on the counter" })).toBeInTheDocument();
  });
});

describe("RulesDrawer placement (P78)", () => {
  it("opens below the one header, so the header's controls stay usable", async () => {
    const { readFileSync } = await import("node:fs");
    const css = readFileSync(`${process.cwd()}/src/styles.css`, "utf8");
    expect(css).toMatch(/\.drawer\s*\{[^}]*top:\s*var\(--header-h\)/);
    expect(css).toMatch(/\.header\s*\{[^}]*min-height:\s*var\(--header-h\)/);
  });
});

describe("RulesDrawer: removing a collection rule (P78)", () => {
  it("switching it off hides it at once with an Undo, and Undo writes nothing", () => {
    vi.useFakeTimers();
    try {
      const { r } = renderDrawer(ready([...BUILTINS]));
      fireEvent.click(screen.getByRole("switch", { name: "Baby crying" }));
      expect(screen.queryByText("Baby crying", { selector: ".rule-name span" })).toBeNull();
      expect(screen.getByRole("status")).toHaveTextContent("Removed Baby crying.");
      fireEvent.click(screen.getByRole("button", { name: "Undo" }));
      act(() => vi.advanceTimersByTime(9000));
      expect(r.setBuiltinOverride).not.toHaveBeenCalled();
      expect(screen.getByText("Baby crying", { selector: ".rule-name span" })).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("after 8 s it goes back to the collection: one write", () => {
    vi.useFakeTimers();
    try {
      const { r } = renderDrawer(ready([...BUILTINS]));
      fireEvent.click(screen.getByRole("switch", { name: "Baby crying" }));
      act(() => vi.advanceTimersByTime(8000));
      expect(r.setBuiltinOverride).toHaveBeenCalledTimes(1);
      expect(r.setBuiltinOverride).toHaveBeenCalledWith("baby-crying", { enabled: false });
    } finally {
      vi.useRealTimers();
    }
  });

  it("closing the drawer within the 8 s writes it once", () => {
    const r = repo();
    const { unmount } = render(
      <RulesDrawer state={ready([...BUILTINS])} repo={r} sources={[cam]} liveSources={[]} uploads={[]} nano={{ state: "available" }} onClose={() => {}} />,
    );
    fireEvent.click(screen.getByRole("switch", { name: "Baby crying" }));
    unmount();
    expect(r.setBuiltinOverride).toHaveBeenCalledTimes(1);
    expect(r.setBuiltinOverride).toHaveBeenCalledWith("baby-crying", { enabled: false });
  });

  it("a failed removal says so, and the rule stays in the list", async () => {
    vi.useFakeTimers();
    try {
      const r = repo({ setBuiltinOverride: vi.fn(async () => Promise.reject(new Error("offline"))) });
      renderDrawer(ready([...BUILTINS]), r);
      fireEvent.click(screen.getByRole("switch", { name: "Baby crying" }));
      await act(async () => vi.advanceTimersByTime(8000));
      expect(screen.getByRole("alert")).toHaveTextContent("Couldn't remove Baby crying: offline");
      expect(screen.getByText("Baby crying", { selector: ".rule-name span" })).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("its editor offers Remove from my rules", () => {
    renderDrawer(ready([...BUILTINS]));
    fireEvent.click(screen.getByRole("button", { name: "Edit Baby crying" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove from my rules" }));
    expect(screen.getByRole("region", { name: "Your rules" })).toBeInTheDocument();
    expect(screen.queryByText("Baby crying", { selector: ".rule-name span" })).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("Removed Baby crying.");
  });

  it("a custom rule's switch still pauses it in place", () => {
    const { r } = renderDrawer(ready([...BUILTINS, cat]));
    fireEvent.click(screen.getByRole("switch", { name: "Cat on the counter" }));
    expect(r.updateCustomRule).toHaveBeenCalledWith("c1", { enabled: false });
    expect(screen.getByText("Cat on the counter", { selector: ".rule-name span" })).toBeInTheDocument();
  });
});

describe("RulesDrawer states", () => {
  it("shows loading and error states", () => {
    const retry = vi.fn();
    const { unmount } = render(
      <RulesDrawer state={{ status: "loading" }} repo={repo()} sources={[]} liveSources={[]} uploads={[]} nano={{ state: "available" }} onClose={() => {}} />,
    );
    expect(screen.getByRole("status")).toHaveTextContent("Loading rules");
    unmount();
    renderDrawer({ status: "error", message: "denied", retry });
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(retry).toHaveBeenCalled();
  });

  it("a rejected custom toggle reverts the switch and shows the error", async () => {
    let fail!: (e: Error) => void;
    const r = repo({ updateCustomRule: vi.fn(() => new Promise<void>((_, rej) => (fail = rej))) });
    renderDrawer(ready([...BUILTINS, cat]), r);
    const sw = screen.getByRole("switch", { name: "Cat on the counter" });
    fireEvent.click(sw);
    expect(sw).not.toBeChecked();
    expect(sw).toBeDisabled();
    await act(async () => fail(new Error("offline")));
    expect(sw).toBeChecked();
    expect(screen.getByText("Couldn't save: offline")).toBeInTheDocument();
  });

  it("Esc and the close button call onClose; the heading takes focus", () => {
    const { onClose } = renderDrawer(ready([...BUILTINS]));
    expect(screen.getByRole("dialog", { name: "Rules" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Rules" })).toHaveFocus();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "Close rules" }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});

describe("RulesDrawer test panel", () => {
  it("a visual custom rule offers Test on a camera with the hub's live sources, once it has a sentence (P88)", () => {
    const live = { ...cam, status: () => "live" as const, start: vi.fn(), stop: vi.fn(), onStatus: () => () => {} };
    render(
      <RulesDrawer state={ready([...BUILTINS])} repo={repo()} sources={[cam]} liveSources={[live]} uploads={[]} nano={{ state: "available" }} onClose={() => {}} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "+ New rule" }));
    fireEvent.click(screen.getByRole("radio", { name: "Custom" }));
    expect(screen.queryByRole("region", { name: "Test on a camera" })).toBeNull();
    fireEvent.change(document.getElementById("rule-detect")!, { target: { value: "A cat on the counter" } });
    expect(screen.getByRole("region", { name: "Test on a camera" })).toBeInTheDocument();
    expect(screen.getByLabelText("Camera to test")).toHaveValue("s1");
  });
});

describe("BuiltinEditor", () => {
  it("has no Delete, saves only changed fields and can reset", async () => {
    const { r } = renderDrawer(ready([...BUILTINS]));
    fireEvent.click(screen.getByRole("button", { name: "Edit Baby crying" }));
    expect(screen.queryByRole("button", { name: /Delete/ })).not.toBeInTheDocument();
    expect(screen.getByText(BUILTINS.find((b) => b.id === "baby-crying")!.detect)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Cooldown (seconds)"), { target: { value: "60" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(r.setBuiltinOverride).toHaveBeenCalledWith("baby-crying", { cooldownSec: 60 }));
    // Back on the list after saving.
    expect(await screen.findByRole("region", { name: "Your rules" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Edit Baby crying" }));
    fireEvent.click(screen.getByRole("button", { name: "Reset to defaults" }));
    await waitFor(() => expect(r.resetBuiltinOverride).toHaveBeenCalledWith("baby-crying"));
  });

  it("shows a cooldown error instead of saving an invalid value", () => {
    const { r } = renderDrawer(ready([...BUILTINS]));
    fireEvent.click(screen.getByRole("button", { name: "Edit Baby crying" }));
    fireEvent.change(screen.getByLabelText("Cooldown (seconds)"), { target: { value: "-5" } });
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    expect(screen.getByText(/whole number from 0/)).toBeInTheDocument();
    expect(r.setBuiltinOverride).not.toHaveBeenCalled();
  });
});

describe("unsaved changes (P43)", () => {
  const edit = () => {
    fireEvent.click(screen.getByRole("button", { name: "Edit Cat on the counter" }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Cat on the table" } });
  };

  it("closing with unsaved changes asks first, inline", () => {
    const { onClose } = renderDrawer(ready([...BUILTINS, cat]));
    edit();
    fireEvent.click(screen.getByRole("button", { name: "Close rules" }));
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toContain("Discard your changes?");
    fireEvent.click(screen.getByRole("button", { name: "Keep editing" }));
    expect(screen.queryByRole("alert")).toBeNull();
    expect((screen.getByLabelText("Name") as HTMLInputElement).value).toBe("Cat on the table");
    fireEvent.click(screen.getByRole("button", { name: "Close rules" }));
    fireEvent.click(screen.getByRole("button", { name: "Discard changes" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("Back with unsaved changes asks too; discarding returns to the list", () => {
    renderDrawer(ready([...BUILTINS, cat]));
    edit();
    fireEvent.click(screen.getByRole("button", { name: "Back to rules" }));
    expect(screen.getByRole("alert").textContent).toContain("Discard your changes?");
    fireEvent.click(screen.getByRole("button", { name: "Discard changes" }));
    expect(screen.getByRole("region", { name: "Your rules" })).toBeInTheDocument();
  });

  it("Escape with unsaved changes asks instead of closing", () => {
    const { onClose } = renderDrawer(ready([...BUILTINS, cat]));
    edit();
    fireEvent.keyDown(screen.getByLabelText("Name"), { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toBeInTheDocument();
  });

  it("an untouched editor closes at once", () => {
    const { onClose } = renderDrawer(ready([...BUILTINS, cat]));
    fireEvent.click(screen.getByRole("button", { name: "Edit Cat on the counter" }));
    fireEvent.click(screen.getByRole("button", { name: "Close rules" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("a changed built-in also asks", () => {
    const { onClose } = renderDrawer(ready([...BUILTINS, cat]));
    fireEvent.click(screen.getByRole("button", { name: "Edit Baby crying" }));
    fireEvent.change(screen.getByLabelText(/Cooldown/), { target: { value: "45" } });
    fireEvent.click(screen.getByRole("button", { name: "Close rules" }));
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toContain("Discard your changes?");
  });
});

describe("close requests from the hub bar (P43)", () => {
  const props = (onClose: () => void, closeRequest: number) => ({
    state: ready([...BUILTINS, cat]), repo: repo(), sources: [cam], liveSources: [], uploads: [],
    nano: { state: "available" as const }, onClose, closeRequest,
  });
  it("a close request with unsaved changes asks; without changes it closes", () => {
    const onClose = vi.fn();
    const { rerender } = render(<RulesDrawer {...props(onClose, 0)} />);
    fireEvent.click(screen.getByRole("button", { name: "Edit Cat on the counter" }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Cat on the table" } });
    rerender(<RulesDrawer {...props(onClose, 1)} />);
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toContain("Discard your changes?");
    fireEvent.click(screen.getByRole("button", { name: "Discard changes" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
  it("a close request on the list closes at once", () => {
    const onClose = vi.fn();
    const { rerender } = render(<RulesDrawer {...props(onClose, 0)} />);
    rerender(<RulesDrawer {...props(onClose, 1)} />);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("severity in sentence case (P43 hand critique)", () => {
  it("rule rows and the built-in editor say Critical / Warning, never lowercase codes", () => {
    renderDrawer(ready([...BUILTINS, cat]));
    const fire = screen.getByText("Unattended fire").closest("li")!;
    expect(within(fire).getByText("Critical")).toBeInTheDocument();
    expect(screen.queryByText("critical")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Edit Baby crying" }));
    expect(screen.getByText("Warning")).toBeInTheDocument();
  });
});

