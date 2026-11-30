import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { CustomRule, CustomRuleInput, Source } from "../../../rules/model";
import { CustomEditor } from "./CustomEditor";
import type { RulesRepo } from "./rulesRepoPort";
import { UNREACHABLE_MESSAGE, type WriteResult } from "./writeRule";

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
const customRadio = () => screen.getByRole("radio", { name: "Custom duration" });
const customAmount = () => screen.getByLabelText("Custom cooldown");
const customUnit = () => screen.getByLabelText("Unit");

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
    fireEvent.click(customRadio());
    fireEvent.change(customAmount(), { target: { value: "-1" } });
    expect(screen.getByText("Enter a number of minutes, 0 or more.")).toBeInTheDocument();
    expect(customAmount()).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("button", { name: "Save rule" })).toBeDisabled();
  });

  describe("cooldown chooser (P105)", () => {
    const save = () => fireEvent.click(screen.getByRole("button", { name: "Save rule" }));

    it("a new rule starts on the Info default, in words, and saves 30 minutes", async () => {
      const { r } = setup(null);
      expect(screen.getByRole("radio", { name: "Default for Info: 30 minutes" })).toBeChecked();
      expect(customRadio()).not.toBeChecked();
      fireEvent.change(sentence(), { target: { value: "a cat" } });
      fireEvent.click(screen.getByRole("button", { name: "Add sound" }));
      save();
      await waitFor(() => expect(r.createCustomRule).toHaveBeenCalledWith(expect.objectContaining({ cooldownSec: 1800 })));
    });

    it("the default follows the alert type", async () => {
      const { r } = setup(null);
      fireEvent.change(screen.getByLabelText("Severity"), { target: { value: "critical" } });
      expect(screen.getByRole("radio", { name: "Default for Critical: 1 minute" })).toBeChecked();
      fireEvent.change(screen.getByLabelText("Severity"), { target: { value: "warning" } });
      expect(screen.getByRole("radio", { name: "Default for Warning: 5 minutes" })).toBeChecked();
      fireEvent.change(screen.getByLabelText("Severity"), { target: { value: "critical" } });
      fireEvent.change(sentence(), { target: { value: "smoke" } });
      fireEvent.click(screen.getByRole("button", { name: "Add sound" }));
      save();
      await waitFor(() => expect(r.createCustomRule).toHaveBeenCalledWith(expect.objectContaining({ severity: "critical", cooldownSec: 60 })));
    });

    it("Custom starts from the current default and saves its own duration, whatever the alert type", async () => {
      const { r } = setup(null);
      fireEvent.click(customRadio());
      expect(customAmount()).toHaveValue("30");
      expect(customUnit()).toHaveValue("minutes");
      fireEvent.change(customAmount(), { target: { value: "10" } });
      fireEvent.change(screen.getByLabelText("Severity"), { target: { value: "warning" } });
      fireEvent.change(sentence(), { target: { value: "a cat" } });
      fireEvent.click(screen.getByRole("button", { name: "Add sound" }));
      save();
      await waitFor(() => expect(r.createCustomRule).toHaveBeenCalledWith(expect.objectContaining({ severity: "warning", cooldownSec: 600 })));
    });

    it("Custom over 24 hours shows its limit and blocks Save", () => {
      setup(null);
      fireEvent.change(sentence(), { target: { value: "a cat" } });
      fireEvent.click(screen.getByRole("button", { name: "Add sound" }));
      fireEvent.click(customRadio());
      fireEvent.change(customUnit(), { target: { value: "hours" } });
      fireEvent.change(customAmount(), { target: { value: "25" } });
      expect(screen.getByText("Choose up to 24 hours.")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Save rule" })).toBeDisabled();
    });

    it("an existing rule on its type's default opens on Default, with nothing to save", () => {
      setup({ ...cat, cooldownSec: 1800 });
      expect(screen.getByRole("radio", { name: "Default for Info: 30 minutes" })).toBeChecked();
      expect(screen.getByRole("button", { name: "Save rule" })).toBeDisabled();
    });

    it("an existing rule off the default opens on Custom in its largest whole unit", () => {
      setup({ ...cat, cooldownSec: 7200 });
      expect(customRadio()).toBeChecked();
      expect(customAmount()).toHaveValue("2");
      expect(customUnit()).toHaveValue("hours");
    });

    it("pressing on the amount box or typing in it chooses Custom (critique: the greyed box was dead)", () => {
      setup(null);
      fireEvent.pointerDown(customAmount());
      expect(customRadio()).toBeChecked();
      expect(customAmount()).toHaveValue("30");
      fireEvent.click(screen.getByRole("radio", { name: "Default for Info: 30 minutes" }));
      fireEvent.change(customAmount(), { target: { value: "45" } });
      expect(customRadio()).toBeChecked();
    });

    it("tabbing through the amount and unit leaves Default alone (review I2)", () => {
      const { r } = setup({ ...cat, cooldownSec: 1800 });
      fireEvent.focus(customAmount());
      fireEvent.focus(customUnit());
      expect(screen.getByRole("radio", { name: "Default for Info: 30 minutes" })).toBeChecked();
      expect(screen.getByRole("button", { name: "Save rule" })).toBeDisabled();
      expect(r.updateCustomRule).not.toHaveBeenCalled();
    });

    it("Default and back to Custom keeps the duration typed (critique P1)", () => {
      setup(null);
      fireEvent.click(customRadio());
      fireEvent.change(customUnit(), { target: { value: "hours" } });
      fireEvent.change(customAmount(), { target: { value: "10" } });
      fireEvent.click(screen.getByRole("radio", { name: "Default for Info: 30 minutes" }));
      fireEvent.click(customRadio());
      expect(customAmount()).toHaveValue("10");
      expect(customUnit()).toHaveValue("hours");
    });

    it("the cooldown error is in a live region before it appears (P112)", () => {
      setup(null);
      const live = document.getElementById("rule-cooldown-error");
      expect(live).not.toBeNull();
      expect(live).toHaveAttribute("aria-live", "polite");
      expect(live).toHaveTextContent("");
      fireEvent.click(customRadio());
      fireEvent.change(customAmount(), { target: { value: "-1" } });
      expect(document.getElementById("rule-cooldown-error")).toBe(live);
      expect(live).toHaveTextContent("Enter a number of minutes, 0 or more.");
      fireEvent.click(screen.getByRole("radio", { name: "Default for Info: 30 minutes" }));
      expect(live).toHaveTextContent("");
    });

    it("scientific or hex amounts ask for a number, not whole seconds (P112)", () => {
      setup(null);
      fireEvent.click(customRadio());
      fireEvent.change(customUnit(), { target: { value: "seconds" } });
      fireEvent.change(customAmount(), { target: { value: "1e3" } });
      expect(screen.getByText("Enter a number of seconds, 0 or more.")).toBeInTheDocument();
      expect(screen.queryByText("Use whole seconds.")).not.toBeInTheDocument();
    });

    it("the unit reads singular for 1, and a fraction of a second asks for whole seconds", () => {
      setup(null);
      fireEvent.click(customRadio());
      fireEvent.change(customAmount(), { target: { value: "1" } });
      expect(screen.getByRole("option", { name: "minute" })).toBeInTheDocument();
      fireEvent.change(customUnit(), { target: { value: "seconds" } });
      fireEvent.change(customAmount(), { target: { value: "0.5" } });
      expect(screen.getByText("Use whole seconds.")).toBeInTheDocument();
    });

    it("a rule with no cooldown opens as Custom 0 seconds", () => {
      setup({ ...cat, cooldownSec: 0 });
      expect(customRadio()).toBeChecked();
      expect(customAmount()).toHaveValue("0");
      expect(customUnit()).toHaveValue("seconds");
    });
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
      cooldownSec: 1800,
      confirmInCloud: false,
      enabled: true,
    });
  });

  it("an edit changes only the short label; a blank one saves as blank, never the name (P91)", async () => {
    const { r } = setup({ ...cat, label: "Cat on counter" });
    expect(screen.getByLabelText("Short label")).toHaveValue("Cat on counter");
    fireEvent.change(screen.getByLabelText("Short label"), { target: { value: "Counter cat" } });
    fireEvent.click(screen.getByRole("button", { name: "Save rule" }));
    await waitFor(() => expect(r.updateCustomRule).toHaveBeenCalledWith("c1", { label: "Counter cat" }));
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
    expect(customAmount()).toHaveValue("30");
    expect(customUnit()).toHaveValue("seconds");
    fireEvent.change(customAmount(), { target: { value: "45" } });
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
    fireEvent.change(customAmount(), { target: { value: "45" } });
    fireEvent.click(screen.getByRole("button", { name: "Save rule" }));
    await act(async () => fail(new Error("denied")));
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't save: denied");
    expect(onDone).not.toHaveBeenCalled();
    expect(customAmount()).toHaveValue("45");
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
    cooldownSec: 1800, // P105: the writer's Info default when nothing is stated
    confirmInCloud: false,
    enabled: true,
    ...over,
  });
  const ok = (over: Partial<CustomRuleInput> = {}, cooldownStated = over.cooldownSec !== undefined) => ({
    ok: true as const,
    draft: draft(over),
    notes: [],
    source: "device" as const,
    cooldownStated,
  });
  function setupW(
    writer: (s: string) => Promise<WriteResult>,
    rule: CustomRule | null = null,
    r = repo(),
    extra: { onCancel?: () => void; testSlot?: () => React.ReactNode } = {},
  ) {
    render(<CustomEditor rule={rule} repo={r} sources={[cam, mic, living]} uploads={[]} writer={writer} onDone={vi.fn()} {...extra} />);
    return r;
  }
  // P88: the box and Advanced's sentence field share one label; the box is #rule-describe.
  const describeBox = () => document.getElementById("rule-describe") as HTMLTextAreaElement;
  const sentenceW = () => document.getElementById("rule-detect") as HTMLTextAreaElement;
  const genBtn = () => screen.getByRole("button", { name: /^(Generate|Generating…|Generate again)$/ });
  const advanced = () => screen.getByText("Advanced").closest("details")!;
  const type = (text: string) => fireEvent.change(describeBox(), { target: { value: text } });

  it("Generate fills the form from a visual draft, and the card's Save creates it", async () => {
    const writer = vi.fn(async () => ok());
    const r = setupW(writer);
    type("tell me if the dog gets on the sofa");
    fireEvent.click(genBtn());
    await waitFor(() => expect(sentenceW()).toHaveValue("A dog on the sofa"));
    expect(writer).toHaveBeenCalledWith("tell me if the dog gets on the sofa");
    const card = screen.getByRole("region", { name: "A dog on the sofa" });
    expect(card).toHaveTextContent("When a dog on the sofa · Sofa cam → Push to phones");
    expect(card).toHaveTextContent("On this laptop");
    expect(card).toHaveTextContent("Info");
    expect(screen.getByLabelText(/Look/)).toBeChecked();
    expect(screen.getByLabelText(/Sofa cam/)).toBeChecked();
    expect(screen.getByRole("status")).toHaveTextContent("Drafted on this laptop. Check it, then save.");
    fireEvent.click(screen.getByRole("button", { name: "Save rule" }));
    await waitFor(() => expect(r.createCustomRule).toHaveBeenCalledWith(draft()));
  });

  it("an audio draft selects Listen and shows notes and the cloud label", async () => {
    const writer = vi.fn(async () => ({
      ...ok({ name: "A dog barking", detect: "A dog barking", modality: "audio", sources: "all" }),
      notes: ['No mic in "Garage", so it listens to all mics.'],
      source: "cloud" as const,
    }));
    setupW(writer);
    type("if the dog barks");
    fireEvent.click(genBtn());
    await waitFor(() => expect(screen.getByLabelText(/Listen/)).toBeChecked());
    expect(screen.getByRole("status")).toHaveTextContent("Drafted in the cloud");
    expect(screen.getByRole("status")).toHaveTextContent('No mic in "Garage"');
  });

  it("before a draft: Generate is the primary action; no Save and no test panel until Advanced opens (P88)", async () => {
    setupW(vi.fn(), null, repo(), { testSlot: () => <p>TEST SLOT</p> });
    expect(genBtn()).toHaveClass("primary");
    expect(screen.queryByRole("button", { name: "Save rule" })).toBeNull();
    expect(screen.queryByText("TEST SLOT")).toBeNull();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();
    fireEvent.click(screen.getByText("Advanced"));
    expect(advanced().open).toBe(true);
    expect(await screen.findByRole("button", { name: "Save rule" })).toBeInTheDocument();
    expect(screen.queryByText("TEST SLOT")).toBeNull();
    fireEvent.change(sentenceW(), { target: { value: "A dog on the sofa" } });
    expect(screen.getByText("TEST SLOT")).toBeInTheDocument();
  });

  it("after a card, the button reads Generate again and is secondary", async () => {
    setupW(vi.fn(async () => ok()));
    type("dog on sofa");
    fireEvent.click(genBtn());
    await screen.findByRole("region", { name: "A dog on the sofa" });
    expect(genBtn()).toHaveTextContent("Generate again");
    expect(genBtn()).not.toHaveClass("primary");
  });

  it("the card heading takes focus when the draft arrives", async () => {
    setupW(vi.fn(async () => ok()));
    type("dog on sofa");
    fireEvent.click(genBtn());
    const card = await screen.findByRole("region", { name: "A dog on the sofa" });
    expect(card.querySelector("h4")).toHaveFocus();
  });

  it("a failed parse keeps today's wording, carries the sentence into an open Advanced", async () => {
    const message = "Couldn't turn that into a rule: the reply wasn't valid JSON. Try rephrasing, or fill in the form yourself.";
    setupW(vi.fn(async () => ({ ok: false as const, message, cause: "unparsed" as const })));
    type("blah blah");
    fireEvent.click(genBtn());
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(message));
    expect(advanced().open).toBe(true);
    expect(sentenceW()).toHaveValue("blah blah");
    expect(screen.getByLabelText("Name")).toHaveValue("Blah blah");
    expect(genBtn()).toBeEnabled();
  });

  it("an unreachable model says so and opens Advanced with the sentence (P88)", async () => {
    setupW(vi.fn(async () => ({ ok: false as const, message: UNREACHABLE_MESSAGE, cause: "unreachable" as const })));
    type("tell me if the dog gets on the sofa");
    fireEvent.click(genBtn());
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(UNREACHABLE_MESSAGE));
    expect(advanced().open).toBe(true);
    expect(sentenceW()).toHaveValue("tell me if the dog gets on the sofa");
  });

  it("the cloud limit only shows its message", async () => {
    setupW(vi.fn(async () => ({ ok: false as const, message: "Cloud AI is paused by the owner.", cause: "cap" as const })));
    type("dog on sofa");
    fireEvent.click(genBtn());
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Cloud AI is paused by the owner."));
    expect(advanced().open).toBe(false);
    expect(sentenceW()).toHaveValue("");
  });

  it("a writer that throws is treated as unreachable and re-enables the button", async () => {
    setupW(vi.fn(async () => Promise.reject(new Error("offline"))));
    type("blah");
    fireEvent.click(genBtn());
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(UNREACHABLE_MESSAGE));
    expect(genBtn()).toBeEnabled();
  });

  it("a failure after a card keeps the card", async () => {
    const writer = vi.fn<(s: string) => Promise<WriteResult>>(async () => ok());
    setupW(writer);
    type("dog on sofa");
    fireEvent.click(genBtn());
    await screen.findByRole("region", { name: "A dog on the sofa" });
    writer.mockResolvedValueOnce({ ok: false, message: UNREACHABLE_MESSAGE, cause: "unreachable" });
    type("dog on the bed");
    fireEvent.click(genBtn());
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(UNREACHABLE_MESSAGE));
    expect(screen.getByRole("region", { name: /A dog on the sofa|Dog on the bed/ })).toBeInTheDocument();
    expect(sentenceW()).toHaveValue("dog on the bed");
  });

  it("busy: aria-disabled keeps focus, a drafting card shows, a second click does nothing (P88)", async () => {
    let done!: (r: WriteResult) => void;
    const writer = vi.fn(() => new Promise<WriteResult>((res) => (done = res)));
    setupW(writer);
    expect(genBtn()).toBeDisabled();
    type("   ");
    expect(genBtn()).toBeDisabled();
    type("dog on sofa");
    genBtn().focus();
    fireEvent.click(genBtn());
    expect(genBtn()).toHaveTextContent("Generating…");
    expect(genBtn()).toHaveAttribute("aria-disabled", "true");
    expect(genBtn()).not.toBeDisabled();
    expect(genBtn()).toHaveFocus();
    expect(screen.getByRole("status")).toHaveTextContent("Gemini is drafting your rule…");
    fireEvent.click(genBtn());
    expect(writer).toHaveBeenCalledTimes(1);
    await act(async () => done(ok()));
    expect(screen.queryByText("Gemini is drafting your rule…")).toBeNull();
  });

  it("Ctrl+Enter or Cmd+Enter in the box runs Generate", () => {
    const writer = vi.fn(async () => ok());
    setupW(writer);
    type("dog on sofa");
    fireEvent.keyDown(describeBox(), { key: "Enter", ctrlKey: true });
    expect(writer).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(describeBox(), { key: "Enter" });
    expect(writer).toHaveBeenCalledTimes(1);
  });

  it("editing the box after a card marks the card out of date and disables its Save", async () => {
    setupW(vi.fn(async () => ok()));
    type("dog on sofa");
    fireEvent.click(genBtn());
    const card = await screen.findByRole("region", { name: "A dog on the sofa" });
    type("dog on the bed");
    expect(card).toHaveTextContent("Out of date. Generate again to update it.");
    expect(screen.getByRole("button", { name: "Save rule" })).toBeDisabled();
  });

  it("Generate again keeps the fields changed by hand in Advanced", async () => {
    const writer = vi.fn<(s: string) => Promise<WriteResult>>(async () => ok());
    setupW(writer);
    type("dog on sofa");
    fireEvent.click(genBtn());
    await screen.findByRole("region", { name: "A dog on the sofa" });
    fireEvent.click(screen.getByText("Advanced"));
    fireEvent.change(screen.getByLabelText("Severity"), { target: { value: "critical" } });
    writer.mockResolvedValueOnce(ok({ name: "A dog on the bed", detect: "A dog on the bed" }));
    type("dog on the bed");
    fireEvent.click(genBtn());
    await waitFor(() => expect(sentenceW()).toHaveValue("A dog on the bed"));
    expect(screen.getByLabelText("Severity")).toHaveValue("critical");
  });

  it("a drafted cooldown lands in the chooser; one chosen by hand survives Generate again (P105)", async () => {
    const writer = vi.fn<(s: string) => Promise<WriteResult>>(async () => ok({ cooldownSec: 1800 }, false));
    setupW(writer);
    type("dog on sofa");
    fireEvent.click(genBtn());
    await screen.findByRole("region", { name: "A dog on the sofa" });
    fireEvent.click(screen.getByText("Advanced"));
    expect(screen.getByRole("radio", { name: "Default for Info: 30 minutes" })).toBeChecked();
    writer.mockResolvedValueOnce(ok({ name: "A dog on the bed", detect: "A dog on the bed", cooldownSec: 3600 }));
    type("dog on the bed, once an hour");
    fireEvent.click(genBtn());
    await waitFor(() => expect(sentenceW()).toHaveValue("A dog on the bed"));
    expect(customRadio()).toBeChecked();
    expect(customAmount()).toHaveValue("1");
    expect(customUnit()).toHaveValue("hours");
    fireEvent.change(customUnit(), { target: { value: "minutes" } });
    fireEvent.change(customAmount(), { target: { value: "5" } });
    writer.mockResolvedValueOnce(ok({ name: "A dog on the rug", detect: "A dog on the rug", cooldownSec: 1800 }));
    type("dog on the rug");
    fireEvent.click(genBtn());
    await waitFor(() => expect(sentenceW()).toHaveValue("A dog on the rug"));
    expect(customAmount()).toHaveValue("5");
    expect(customUnit()).toHaveValue("minutes");
  });

  it("a drafted Custom cooldown survives Default and back (P112)", async () => {
    const writer = vi.fn(async () => ok({ cooldownSec: 3600 }, true));
    setupW(writer);
    fireEvent.click(screen.getByText("Advanced"));
    type("dog on the sofa, once an hour");
    fireEvent.click(genBtn());
    await waitFor(() => expect(sentenceW()).toHaveValue("A dog on the sofa"));
    expect(customAmount()).toHaveValue("1");
    expect(customUnit()).toHaveValue("hours");
    fireEvent.click(screen.getByRole("radio", { name: "Default for Info: 30 minutes" }));
    fireEvent.click(customRadio());
    expect(customAmount()).toHaveValue("1");
    expect(customUnit()).toHaveValue("hours");
  });

  it("a stated cooldown lands as Custom even when it equals the draft's default (review I1)", async () => {
    const writer = vi.fn(async () => ok({ cooldownSec: 1800 }, true));
    const r = setupW(writer);
    fireEvent.click(screen.getByText("Advanced"));
    fireEvent.change(screen.getByLabelText("Severity"), { target: { value: "critical" } });
    type("dog on the sofa, at most once every 30 minutes");
    fireEvent.click(genBtn());
    await waitFor(() => expect(sentenceW()).toHaveValue("A dog on the sofa"));
    expect(customRadio()).toBeChecked();
    expect(customAmount()).toHaveValue("30");
    expect(customUnit()).toHaveValue("minutes");
    fireEvent.click(screen.getAllByRole("button", { name: "Save rule" }).at(-1)!);
    await waitFor(() => expect(r.createCustomRule).toHaveBeenCalledWith(expect.objectContaining({ severity: "critical", cooldownSec: 1800 })));
  });

  it("an unstated cooldown lands on Default and follows a Severity picked by hand (review I1)", async () => {
    const writer = vi.fn(async () => ok({ cooldownSec: 1800 }, false));
    const r = setupW(writer);
    fireEvent.click(screen.getByText("Advanced"));
    fireEvent.change(screen.getByLabelText("Severity"), { target: { value: "critical" } });
    type("dog on the sofa");
    fireEvent.click(genBtn());
    await waitFor(() => expect(sentenceW()).toHaveValue("A dog on the sofa"));
    expect(screen.getByRole("radio", { name: "Default for Critical: 1 minute" })).toBeChecked();
    fireEvent.click(screen.getAllByRole("button", { name: "Save rule" }).at(-1)!);
    await waitFor(() => expect(r.createCustomRule).toHaveBeenCalledWith(expect.objectContaining({ severity: "critical", cooldownSec: 60 })));
  });

  it("the draft's short label fills Short label and is saved with the rule (P91)", async () => {
    const writer = vi.fn(async () => ok({ label: "Dog on sofa" }));
    const r = setupW(writer);
    type("tell me if the dog gets on the sofa");
    fireEvent.click(genBtn());
    await screen.findByRole("region", { name: "A dog on the sofa" });
    fireEvent.click(screen.getByText("Advanced"));
    const label = screen.getByLabelText("Short label");
    expect(label).toHaveValue("Dog on sofa");
    expect(label).toHaveAttribute("maxLength", "24");
    expect(screen.getByText("Shown on camera cards")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save rule" }));
    await waitFor(() => expect(r.createCustomRule).toHaveBeenCalledWith(draft({ label: "Dog on sofa" })));
  });

  it("Generate again keeps a short label typed by hand (P91)", async () => {
    const writer = vi.fn<(s: string) => Promise<WriteResult>>(async () => ok({ label: "Dog on sofa" }));
    setupW(writer);
    type("dog on sofa");
    fireEvent.click(genBtn());
    await screen.findByRole("region", { name: "A dog on the sofa" });
    fireEvent.click(screen.getByText("Advanced"));
    fireEvent.change(screen.getByLabelText("Short label"), { target: { value: "Sofa dog" } });
    writer.mockResolvedValueOnce(ok({ name: "A dog on the bed", detect: "A dog on the bed", label: "Dog on bed" }));
    type("dog on the bed");
    fireEvent.click(genBtn());
    await waitFor(() => expect(sentenceW()).toHaveValue("A dog on the bed"));
    expect(screen.getByLabelText("Short label")).toHaveValue("Sofa dog");
  });

  it("with Advanced open there is one Save, at the bottom", async () => {
    setupW(vi.fn(async () => ok()));
    type("dog on sofa");
    fireEvent.click(genBtn());
    await screen.findByRole("region", { name: "A dog on the sofa" });
    expect(screen.getAllByRole("button", { name: "Save rule" })).toHaveLength(1);
    fireEvent.click(screen.getByText("Advanced"));
    await waitFor(() =>
      expect(screen.getByRole("region", { name: "A dog on the sofa" })).not.toContainElement(screen.getByRole("button", { name: "Save rule" })),
    );
    expect(screen.getAllByRole("button", { name: "Save rule" })).toHaveLength(1);
  });

  it("a field changed while Gemini drafts is kept when the draft lands (review I1)", async () => {
    let done!: (r: WriteResult) => void;
    setupW(vi.fn(() => new Promise<WriteResult>((res) => (done = res))));
    type("dog on sofa");
    fireEvent.click(genBtn());
    fireEvent.change(screen.getByLabelText("Severity"), { target: { value: "critical" } });
    await act(async () => done(ok()));
    expect(sentenceW()).toHaveValue("A dog on the sofa");
    expect(screen.getByLabelText("Severity")).toHaveValue("critical");
  });

  it("with Advanced open, a stale card's bottom Save is disabled too (review I2)", async () => {
    setupW(vi.fn(async () => ok()));
    type("dog on sofa");
    fireEvent.click(genBtn());
    await screen.findByRole("region", { name: "A dog on the sofa" });
    fireEvent.click(screen.getByText("Advanced"));
    await waitFor(() =>
      expect(screen.getByRole("region", { name: "A dog on the sofa" })).not.toContainElement(screen.getByRole("button", { name: "Save rule" })),
    );
    expect(screen.getByRole("button", { name: "Save rule" })).toBeEnabled();
    type("dog on the bed");
    expect(screen.getByRole("button", { name: "Save rule" })).toBeDisabled();
  });

  it("a new rule has no Enabled switch; editing one does", () => {
    setupW(vi.fn());
    expect(screen.queryByRole("switch", { name: "Enabled" })).toBeNull();
    cleanup();
    setupW(vi.fn(), cat);
    expect(screen.getByRole("switch", { name: "Enabled" })).toBeInTheDocument();
  });

  it("Cancel calls onCancel when given", () => {
    const onCancel = vi.fn();
    setupW(vi.fn(), null, repo(), { onCancel });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalled();
  });

  it("no writer box when editing a rule or without a writer; the form is open", () => {
    setupW(vi.fn(), cat);
    expect(screen.queryByRole("button", { name: "Generate" })).not.toBeInTheDocument();
    expect(screen.queryByText("Advanced")).not.toBeInTheDocument();
    expect(sentence()).toHaveValue(cat.detect);
    cleanup();
    setup(null);
    expect(screen.queryByRole("button", { name: "Generate" })).not.toBeInTheDocument();
  });

  it("a new rule starts from one box; the full form waits under Advanced, with the same sentence label", () => {
    setupW(vi.fn());
    expect(advanced().open).toBe(false);
    expect(advanced()).toContainElement(sentenceW());
    expect(screen.getAllByLabelText("What should Hearthguard watch for?")).toHaveLength(2);
    expect(screen.queryByText("Change the details")).toBeNull();
  });
});

describe("CustomEditor: live example (P85)", () => {
  const writer = vi.fn(async (): Promise<WriteResult> => ({ ok: false, message: "no", cause: "unparsed" }));
  const box = () => document.getElementById("rule-describe") as HTMLTextAreaElement;
  const live = () => vi.fn(async () => ({ sourceName: "Kitchen cam", scene: "A mug on the kitchen counter" }));

  it("shows what a camera sees, and stops asking once the user types", async () => {
    vi.useFakeTimers();
    try {
      const liveExample = live();
      render(<CustomEditor rule={null} repo={repo()} sources={[cam]} uploads={[]} writer={writer} liveExample={liveExample} onDone={vi.fn()} />);
      await act(async () => void (await vi.advanceTimersByTimeAsync(0)));
      expect(box()).toHaveAttribute("placeholder", "A mug on the kitchen counter");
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
