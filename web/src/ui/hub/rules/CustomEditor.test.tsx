import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { CustomRule, Source } from "../../../rules/model";
import { CustomEditor } from "./CustomEditor";
import type { RulesRepo } from "./rulesRepoPort";

const cam: Source = { id: "s1", name: "Kitchen cam", room: "Kitchen", kind: "local", modalities: ["video"] };
const mic: Source = { id: "s2", name: "Nursery mic", room: "Nursery", kind: "local", modalities: ["audio"] };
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

function setup(rule: CustomRule | null, r = repo(), testSlot?: () => React.ReactNode) {
  const onDone = vi.fn();
  render(<CustomEditor rule={rule} repo={r} sources={[cam, mic]} uploads={[]} testSlot={testSlot} onDone={onDone} />);
  return { r, onDone };
}

const sentence = () => screen.getByLabelText("What should Hearthguard watch for?");
const name = () => screen.getByLabelText("Name");

describe("CustomEditor", () => {
  it("the sentence fills Name until Name is edited by hand", () => {
    setup(null);
    fireEvent.change(sentence(), { target: { value: "a cat on the counter" } });
    expect(name()).toHaveValue("A cat on the counter");
    fireEvent.change(name(), { target: { value: "Cat alert" } });
    fireEvent.change(sentence(), { target: { value: "a cat on the table" } });
    expect(name()).toHaveValue("Cat alert");
  });

  it("Save is disabled with an empty sentence; a bad cooldown shows its error", () => {
    setup(null);
    expect(screen.getByRole("button", { name: "Save rule" })).toBeDisabled();
    fireEvent.change(sentence(), { target: { value: "a cat" } });
    fireEvent.change(screen.getByLabelText("Cooldown (seconds)"), { target: { value: "-1" } });
    expect(screen.getByText(/whole number from 0/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save rule" })).toBeDisabled();
  });

  it("creates a rule from the form", async () => {
    const { r, onDone } = setup(null);
    fireEvent.change(sentence(), { target: { value: "A cat on the kitchen counter" } });
    fireEvent.click(screen.getByRole("button", { name: "Add sound" }));
    fireEvent.click(screen.getByRole("button", { name: "Save rule" }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(r.createCustomRule).toHaveBeenCalledWith({
      name: "A cat on the kitchen counter",
      detect: "A cat on the kitchen counter",
      modality: "visual",
      sources: "all",
      severity: "info",
      actions: [{ type: "sound", sound: "bark", on: "detecting" }],
      cooldownSec: 30,
      confirmInCloud: false,
      enabled: true,
    });
  });

  it("switching visual to audio after picking a camera resets sources to all", async () => {
    const { r } = setup(null);
    fireEvent.change(sentence(), { target: { value: "A dog barking" } });
    fireEvent.click(screen.getByLabelText(/Kitchen cam/));
    fireEvent.click(screen.getByLabelText(/Listen/));
    expect(screen.getByLabelText("All mics")).toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Save rule" }));
    await waitFor(() => expect(r.createCustomRule).toHaveBeenCalled());
    expect(r.createCustomRule).toHaveBeenCalledWith(expect.objectContaining({ modality: "audio", sources: "all" }));
  });

  it("edits a rule: Save sends the changed fields", async () => {
    const { r, onDone } = setup(cat);
    fireEvent.change(screen.getByLabelText("Cooldown (seconds)"), { target: { value: "45" } });
    fireEvent.click(screen.getByRole("button", { name: "Save rule" }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(r.updateCustomRule).toHaveBeenCalledWith("c1", { cooldownSec: 45 });
  });

  it("deletes with an inline confirm", async () => {
    const { r, onDone } = setup(cat);
    fireEvent.click(screen.getByRole("button", { name: "Delete rule" }));
    expect(screen.getByText("Delete “Cat on the counter”?")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Keep" }));
    expect(screen.queryByText("Delete “Cat on the counter”?")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Delete rule" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(r.deleteCustomRule).toHaveBeenCalledWith("c1"));
    expect(onDone).toHaveBeenCalled();
  });

  it("a rejected save shows its message and keeps the form", async () => {
    let fail!: (e: Error) => void;
    const { onDone } = setup(cat, repo({ updateCustomRule: vi.fn(() => new Promise<void>((_, rej) => (fail = rej))) }));
    fireEvent.change(screen.getByLabelText("Cooldown (seconds)"), { target: { value: "45" } });
    fireEvent.click(screen.getByRole("button", { name: "Save rule" }));
    await act(async () => fail(new Error("denied")));
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't save: denied");
    expect(onDone).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Cooldown (seconds)")).toHaveValue(45);
  });

  it("shows the test slot for visual rules and the cloud note for audio rules", () => {
    setup(null, repo(), () => <p>TEST SLOT</p>);
    expect(screen.getByText("TEST SLOT")).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText(/Listen/));
    expect(screen.queryByText("TEST SLOT")).not.toBeInTheDocument();
    expect(screen.getByText(/Sound rules are checked in the cloud/)).toBeInTheDocument();
  });
});
