import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { SoundDoc } from "../../../actions/soundsRepo";
import { MAX_ACTIONS, type Action, type Source } from "../../../rules/model";
import { ActionsPicker } from "./ActionsPicker";
import { SourcesPicker } from "./SourcesPicker";

const cam: Source = { id: "s1", name: "Kitchen cam", room: "Kitchen", kind: "local", modalities: ["video"] };
const cam2: Source = { id: "s3", name: "Hall cam", room: "Hall", kind: "webrtc", modalities: ["video", "audio"] };
const mic: Source = { id: "s2", name: "Nursery mic", room: "Nursery", kind: "local", modalities: ["audio"] };
const up = { id: "u1", name: "Hiss" } as SoundDoc;

describe("SourcesPicker", () => {
  it("filters by modality", () => {
    render(<SourcesPicker modality="audio" sources={[cam, cam2, mic]} value="all" onChange={() => {}} />);
    expect(screen.getByLabelText("All mics")).toBeChecked();
    expect(screen.queryByLabelText(/Kitchen cam/)).not.toBeInTheDocument();
    expect(screen.getByLabelText(/Nursery mic/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Hall cam/)).toBeInTheDocument();
  });

  it('choosing a source replaces "all"; clearing the last restores "all"', () => {
    const onChange = vi.fn();
    const { rerender } = render(<SourcesPicker modality="visual" sources={[cam, cam2]} value="all" onChange={onChange} />);
    fireEvent.click(screen.getByLabelText(/Kitchen cam/));
    expect(onChange).toHaveBeenLastCalledWith(["s1"]);
    rerender(<SourcesPicker modality="visual" sources={[cam, cam2]} value={["s1"]} onChange={onChange} />);
    expect(screen.getByLabelText("All cameras")).not.toBeChecked();
    fireEvent.click(screen.getByLabelText(/Kitchen cam/));
    expect(onChange).toHaveBeenLastCalledWith("all");
  });

  it("choosing All clears specific sources", () => {
    const onChange = vi.fn();
    render(<SourcesPicker modality="visual" sources={[cam, cam2]} value={["s1"]} onChange={onChange} />);
    fireEvent.click(screen.getByLabelText("All cameras"));
    expect(onChange).toHaveBeenLastCalledWith("all");
  });

  it('SourcesPicker shows unknown ids as "removed source"', () => {
    const onChange = vi.fn();
    render(<SourcesPicker modality="visual" sources={[cam]} value={["s1", "gone"]} onChange={onChange} />);
    const removed = screen.getByLabelText("removed source");
    expect(removed).toBeChecked();
    fireEvent.click(removed);
    expect(onChange).toHaveBeenLastCalledWith(["s1"]);
  });
});

function renderActions(value: Action[], uploads: SoundDoc[] = []) {
  const onChange = vi.fn();
  const r = render(<ActionsPicker value={value} onChange={onChange} uploads={uploads} />);
  return { onChange, ...r };
}

describe("ActionsPicker", () => {
  it("toggles push and siren", () => {
    const { onChange } = renderActions([]);
    fireEvent.click(screen.getByLabelText(/Push to phones/));
    expect(onChange).toHaveBeenLastCalledWith([{ type: "push" }]);
    fireEvent.click(screen.getByLabelText(/Siren on the hub/));
    expect(onChange).toHaveBeenLastCalledWith([{ type: "siren" }]);
  });

  it("escalate is disabled without push", () => {
    renderActions([]);
    expect(screen.getByLabelText(/Escalate to backup contacts/)).toBeDisabled();
  });

  it("unchecking push also removes escalate", () => {
    const { onChange } = renderActions([{ type: "push" }, { type: "escalate" }, { type: "siren" }]);
    fireEvent.click(screen.getByLabelText(/Push to phones/));
    expect(onChange).toHaveBeenLastCalledWith([{ type: "siren" }]);
  });

  it("adds a sound row defaulting to bark on the detecting device", () => {
    const { onChange } = renderActions([]);
    fireEvent.click(screen.getByRole("button", { name: "Add sound" }));
    expect(onChange).toHaveBeenLastCalledWith([{ type: "sound", sound: "bark", on: "detecting" }]);
  });

  it("changes a sound row's sound and target, and removes it", () => {
    const { onChange } = renderActions([{ type: "push" }, { type: "sound", sound: "bark", on: "detecting" }], [up]);
    const row = screen.getByRole("group", { name: "Sound 1" });
    fireEvent.change(within(row).getByLabelText("Sound"), { target: { value: "u1" } });
    expect(onChange).toHaveBeenLastCalledWith([{ type: "push" }, { type: "sound", sound: "u1", on: "detecting" }]);
    fireEvent.change(within(row).getByLabelText("Play on"), { target: { value: "hub" } });
    expect(onChange).toHaveBeenLastCalledWith([{ type: "push" }, { type: "sound", sound: "bark", on: "hub" }]);
    fireEvent.click(within(row).getByRole("button", { name: "Remove sound" }));
    expect(onChange).toHaveBeenLastCalledWith([{ type: "push" }]);
  });

  it("disables Add sound at MAX_ACTIONS", () => {
    const sounds: Action[] = Array.from({ length: MAX_ACTIONS }, () => ({ type: "sound", sound: "bark", on: "hub" }));
    renderActions(sounds);
    expect(screen.getByRole("button", { name: "Add sound" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Add spoken phrase" })).toBeDisabled();
  });

  it("adds a spoken phrase row on the detecting device", () => {
    const { onChange } = renderActions([]);
    fireEvent.click(screen.getByRole("button", { name: "Add spoken phrase" }));
    expect(onChange).toHaveBeenLastCalledWith([{ type: "speak", text: "Off the counter!", on: "detecting" }]);
  });

  it("edits a phrase's text and target, previews and removes it", () => {
    const onPreviewSpeak = vi.fn();
    const onChange = vi.fn();
    render(
      <ActionsPicker
        value={[{ type: "push" }, { type: "speak", text: "Off!", on: "detecting" }]}
        onChange={onChange}
        uploads={[]}
        onPreviewSpeak={onPreviewSpeak}
      />,
    );
    const row = screen.getByRole("group", { name: "Phrase 1" });
    const input = within(row).getByLabelText("Phrase") as HTMLInputElement;
    expect(input.maxLength).toBe(120);
    fireEvent.change(input, { target: { value: "Get down!" } });
    expect(onChange).toHaveBeenLastCalledWith([{ type: "push" }, { type: "speak", text: "Get down!", on: "detecting" }]);
    fireEvent.change(within(row).getByLabelText("Say on"), { target: { value: "all" } });
    expect(onChange).toHaveBeenLastCalledWith([{ type: "push" }, { type: "speak", text: "Off!", on: "all" }]);
    fireEvent.click(within(row).getByRole("button", { name: "Preview phrase" }));
    expect(onPreviewSpeak).toHaveBeenCalledWith("Off!");
    fireEvent.click(within(row).getByRole("button", { name: "Remove phrase" }));
    expect(onChange).toHaveBeenLastCalledWith([{ type: "push" }]);
  });
});
