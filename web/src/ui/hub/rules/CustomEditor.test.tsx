import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { CustomRule, CustomRuleInput, Source } from "../../../rules/model";
import { CustomEditor } from "./CustomEditor";
import type { RulesRepo } from "./rulesRepoPort";
import type { WriteResult } from "./writeRule";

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

describe("CustomEditor: Describe it", () => {
  const living: Source = { id: "cam1", name: "Sofa cam", room: "Living room", kind: "local", modalities: ["video"] };
  const draft = (over: Partial<CustomRuleInput> = {}): CustomRuleInput => ({
    name: "A dog on the sofa",
    detect: "A dog on the sofa",
    modality: "visual",
    sources: ["cam1"],
    severity: "info",
    actions: [{ type: "push" }],
    cooldownSec: 30,
    confirmInCloud: false,
    enabled: true,
    ...over,
  });
  function setupW(writer: (s: string) => Promise<WriteResult>, rule: CustomRule | null = null, r = repo()) {
    render(<CustomEditor rule={rule} repo={r} sources={[cam, mic, living]} uploads={[]} writer={writer} onDone={vi.fn()} />);
    return r;
  }
  // P78: with a writer, a new rule starts from one box; the form's own sentence field sits under "Change the details".
  const describeBox = () => screen.getByLabelText("What should Hearthguard watch for?");
  const sentenceW = () => screen.getByLabelText("What it looks or listens for");
  const writeBtn = () => screen.getByRole("button", { name: /Write it for me|Writing…/ });

  it("Write it for me fills the form from a visual draft, and Save creates it", async () => {
    const writer = vi.fn(async () => ({ ok: true as const, draft: draft(), notes: [], source: "device" as const }));
    const r = setupW(writer);
    fireEvent.change(describeBox(), { target: { value: "tell me if the dog gets on the sofa" } });
    fireEvent.click(writeBtn());
    await waitFor(() => expect(sentenceW()).toHaveValue("A dog on the sofa"));
    expect(writer).toHaveBeenCalledWith("tell me if the dog gets on the sofa");
    const card = screen.getByRole("region", { name: "A dog on the sofa" });
    expect(card).toHaveTextContent(/^A dog on the sofa/);
    expect(card).toHaveTextContent("When a dog on the sofa · Sofa cam → push");
    expect(card).toHaveTextContent("On this laptop");
    expect(card).toHaveTextContent("Info");
    expect(screen.getByLabelText(/Look/)).toBeChecked();
    expect(screen.getByLabelText(/Sofa cam/)).toBeChecked();
    expect(screen.getByLabelText("Push to phones")).toBeChecked();
    expect(screen.getByRole("status")).toHaveTextContent("Drafted on this laptop. Check it, then save.");
    fireEvent.click(screen.getByRole("button", { name: "Save rule" }));
    await waitFor(() => expect(r.createCustomRule).toHaveBeenCalledWith(draft()));
  });

  it("an audio draft selects Listen and shows notes and the cloud label", async () => {
    const writer = vi.fn(async () => ({
      ok: true as const,
      draft: draft({ name: "A dog barking", detect: "A dog barking", modality: "audio", sources: "all" }),
      notes: ['No mic in "Garage", so it listens to all mics.'],
      source: "cloud" as const,
    }));
    setupW(writer);
    fireEvent.change(describeBox(), { target: { value: "if the dog barks" } });
    fireEvent.click(writeBtn());
    await waitFor(() => expect(screen.getByLabelText(/Listen/)).toBeChecked());
    expect(screen.getByRole("status")).toHaveTextContent("Drafted in the cloud");
    expect(screen.getByRole("status")).toHaveTextContent('No mic in "Garage"');
  });

  it("a failed draft shows the message and leaves the form alone", async () => {
    const message = "Couldn't turn that into a rule: the reply wasn't valid JSON. Try rephrasing, or fill in the form yourself.";
    setupW(vi.fn(async () => ({ ok: false as const, message })));
    fireEvent.change(describeBox(), { target: { value: "blah" } });
    fireEvent.click(writeBtn());
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(message));
    expect(sentenceW()).toHaveValue("");
    expect(screen.queryByRole("button", { name: "Save rule" })).toBeInTheDocument();
    expect(writeBtn()).toBeEnabled();
  });

  it("a writer that throws shows an alert and re-enables the button", async () => {
    setupW(vi.fn(async () => Promise.reject(new Error("offline"))));
    fireEvent.change(describeBox(), { target: { value: "blah" } });
    fireEvent.click(writeBtn());
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Couldn't turn that into a rule: offline"));
    expect(writeBtn()).toBeEnabled();
  });

  it("the button is disabled when blank and while writing", async () => {
    let done!: (r: WriteResult) => void;
    const writer = vi.fn(() => new Promise<WriteResult>((res) => (done = res)));
    setupW(writer);
    expect(writeBtn()).toBeDisabled();
    fireEvent.change(describeBox(), { target: { value: "   " } });
    expect(writeBtn()).toBeDisabled();
    fireEvent.change(describeBox(), { target: { value: "dog on sofa" } });
    fireEvent.click(writeBtn());
    expect(writeBtn()).toBeDisabled();
    expect(writeBtn()).toHaveTextContent("Writing…");
    fireEvent.click(writeBtn());
    expect(writer).toHaveBeenCalledTimes(1);
    await act(async () => done({ ok: true, draft: draft(), notes: [], source: "unknown" }));
    expect(writeBtn()).toBeEnabled();
  });

  it("no writer box when editing a rule or without a writer; the form is open", () => {
    setupW(vi.fn(), cat);
    expect(screen.queryByRole("button", { name: "Write it for me" })).not.toBeInTheDocument();
    expect(screen.queryByText("Change the details")).not.toBeInTheDocument();
    expect(sentence()).toHaveValue(cat.detect);
    cleanup();
    setup(null);
    expect(screen.queryByRole("button", { name: "Write it for me" })).not.toBeInTheDocument();
  });

  it("a new rule starts from one box; the full form waits under Change the details (P78)", () => {
    setupW(vi.fn());
    expect(screen.getAllByRole("textbox", { name: "What should Hearthguard watch for?" })).toHaveLength(1);
    expect(screen.queryByLabelText("Describe it in your own words")).not.toBeInTheDocument();
    const details = screen.getByText("Change the details").closest("details")!;
    expect(details.open).toBe(false);
    expect(details).toContainElement(sentenceW());
  });
});

describe("CustomEditor: live example (P85)", () => {
  const writer = vi.fn(async (): Promise<WriteResult> => ({ ok: false, message: "no" }));
  const box = () => screen.getByLabelText("What should Hearthguard watch for?");
  const live = () => vi.fn(async () => ({ sourceName: "Kitchen cam", scene: "A mug on the kitchen counter" }));

  it("shows what a camera sees, and stops asking once the user types", async () => {
    vi.useFakeTimers();
    try {
      const liveExample = live();
      render(<CustomEditor rule={null} repo={repo()} sources={[cam]} uploads={[]} writer={writer} liveExample={liveExample} onDone={vi.fn()} />);
      await act(async () => void (await vi.advanceTimersByTimeAsync(0)));
      expect(box()).toHaveAttribute("placeholder", "Kitchen cam: a mug on the kitchen counter");
      fireEvent.change(box(), { target: { value: "a cat" } });
      const calls = liveExample.mock.calls.length;
      await act(async () => void (await vi.advanceTimersByTimeAsync(12_000)));
      expect(liveExample).toHaveBeenCalledTimes(calls);
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps the fixed example without a live source", () => {
    render(<CustomEditor rule={null} repo={repo()} sources={[cam]} uploads={[]} writer={writer} onDone={vi.fn()} />);
    expect(box()).toHaveAttribute("placeholder", "Tell me if the dog gets on the sofa…");
  });

  it("never asks when editing an existing rule", async () => {
    const liveExample = live();
    render(<CustomEditor rule={cat} repo={repo()} sources={[cam]} uploads={[]} writer={writer} liveExample={liveExample} onDone={vi.fn()} />);
    await act(async () => void (await new Promise((r) => setTimeout(r, 0))));
    expect(liveExample).not.toHaveBeenCalled();
  });
});
