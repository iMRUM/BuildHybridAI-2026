import { fireEvent, render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useAlarmShortcut } from "./useAlarmShortcut";

function Harness({ alarms = [1000, 2000], disabledAt, modal }: { alarms?: number[]; disabledAt?: number; modal?: boolean }) {
  useAlarmShortcut();
  return (
    <div>
      <input aria-label="Ask" />
      <select aria-label="Pick">
        <option>one</option>
      </select>
      <div contentEditable suppressContentEditableWarning aria-label="Note">
        note
      </div>
      {alarms.map((at) => (
        <div className="tile-answers" key={at}>
          <button data-alarm-seen="" data-alarm-at={at} disabled={at === disabledAt}>
            Seen it {at}
          </button>
          <button>False alarm {at}</button>
        </div>
      ))}
      {modal && <div aria-modal="true">dialog</div>}
    </div>
  );
}

const pressA = (target: Element = document.body, init: KeyboardEventInit = {}) =>
  fireEvent.keyDown(target, { key: "a", ...init });

describe("useAlarmShortcut (P100)", () => {
  it("A focuses the newest alarm's Seen it", () => {
    const { getByText } = render(<Harness />);
    expect(pressA()).toBe(false);
    expect(document.activeElement).toBe(getByText("Seen it 2000"));
  });

  it("A again cycles to the next alarm and wraps", () => {
    const { getByText } = render(<Harness />);
    pressA();
    expect(document.activeElement).toBe(getByText("Seen it 2000"));
    pressA(document.activeElement!);
    expect(document.activeElement).toBe(getByText("Seen it 1000"));
    pressA(document.activeElement!, { key: "A" });
    expect(document.activeElement).toBe(getByText("Seen it 2000"));
  });

  it("cycles on from a sibling answer button of the same alarm", () => {
    const { getByText } = render(<Harness />);
    getByText("False alarm 2000").focus();
    pressA(document.activeElement!);
    expect(document.activeElement).toBe(getByText("Seen it 1000"));
  });

  it("is ignored while typing in an input, a select or a contenteditable", () => {
    const { getByLabelText } = render(<Harness />);
    for (const label of ["Ask", "Pick", "Note"]) {
      const el = getByLabelText(label);
      el.focus();
      expect(pressA(el)).toBe(true);
      expect(document.activeElement).toBe(el);
    }
  });

  it("is ignored with a modifier held or on key repeat", () => {
    render(<Harness />);
    for (const init of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { repeat: true }]) {
      expect(pressA(document.body, init)).toBe(true);
      expect(document.activeElement).toBe(document.body);
    }
  });

  it("is ignored while a dialog is open", () => {
    render(<Harness modal />);
    expect(pressA()).toBe(true);
    expect(document.activeElement).toBe(document.body);
  });

  it("skips a disabled Seen it", () => {
    const { getByText } = render(<Harness disabledAt={2000} />);
    pressA();
    expect(document.activeElement).toBe(getByText("Seen it 1000"));
  });

  it("does nothing when no alarm is open", () => {
    render(<Harness alarms={[]} />);
    expect(pressA()).toBe(true);
    expect(document.activeElement).toBe(document.body);
  });

  it("removes its listener on unmount", () => {
    const { unmount } = render(<Harness />);
    unmount();
    expect(pressA()).toBe(true);
  });
});
