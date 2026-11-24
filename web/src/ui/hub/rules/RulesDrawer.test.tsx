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

describe("RulesDrawer list", () => {
  it("groups built-ins and custom rules", () => {
    renderDrawer(ready([...BUILTINS, cat]));
    const builtins = screen.getByRole("region", { name: "Built-in" });
    expect(within(builtins).getByText("Unattended fire")).toBeInTheDocument();
    const mine = screen.getByRole("region", { name: "Your rules" });
    expect(within(mine).getByText("Cat on the counter")).toBeInTheDocument();
    expect(within(mine).getByText("Kitchen cam")).toBeInTheDocument();
    expect(within(mine).getByText("sound: bark on detecting device")).toBeInTheDocument();
  });

  it("shows the empty state for custom rules with a New rule action", () => {
    renderDrawer(ready([...BUILTINS]));
    const mine = screen.getByRole("region", { name: "Your rules" });
    expect(within(mine).getByText("No custom rules yet")).toBeInTheDocument();
    fireEvent.click(within(mine).getByRole("button", { name: "New rule" }));
    expect(screen.getByLabelText("What should Hearthguard watch for?")).toBeInTheDocument();
  });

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

  it("toggles a built-in and a custom rule", async () => {
    const { r } = renderDrawer(ready([...BUILTINS, cat]));
    fireEvent.click(screen.getByRole("switch", { name: "Unattended fire" }));
    expect(r.setBuiltinOverride).toHaveBeenCalledWith("unattended-fire", { enabled: false });
    fireEvent.click(screen.getByRole("switch", { name: "Cat on the counter" }));
    expect(r.updateCustomRule).toHaveBeenCalledWith("c1", { enabled: false });
  });

  it("a rejected toggle reverts the switch and shows the error", async () => {
    let fail!: (e: Error) => void;
    const r = repo({ setBuiltinOverride: vi.fn(() => new Promise<void>((_, rej) => (fail = rej))) });
    renderDrawer(ready([...BUILTINS]), r);
    const sw = screen.getByRole("switch", { name: "Baby crying" });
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
  it("a visual custom rule offers Test on a camera with the hub's live sources", () => {
    const live = { ...cam, status: () => "live" as const, start: vi.fn(), stop: vi.fn(), onStatus: () => () => {} };
    render(
      <RulesDrawer state={ready([...BUILTINS])} repo={repo()} sources={[cam]} liveSources={[live]} uploads={[]} nano={{ state: "available" }} onClose={() => {}} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "+ New rule" }));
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
    expect(await screen.findByRole("region", { name: "Built-in" })).toBeInTheDocument();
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

