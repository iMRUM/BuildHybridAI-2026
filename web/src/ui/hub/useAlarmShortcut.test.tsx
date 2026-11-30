import { fireEvent, render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useAlarmShortcut } from "./useAlarmShortcut";

function Harness({ alarms = [1000, 2000], disabledAt, modal }: { alarms?: number[]; disabledAt?: number; modal?: boolean }) {
  useAlarmShortcut();
  return (
    <div>
      <input aria-label="Ask" />
      <input type="checkbox" aria-label="Box" />
      <input type="radio" aria-label="Choice" />
      <input type="range" aria-label="Level" />
      <input type="text" aria-label="Name" />
      <input type="weird" aria-label="Odd" />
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

  it("works from a checkbox, a radio or a range (P107)", () => {
    const { getByLabelText, getByText } = render(<Harness />);
    for (const label of ["Box", "Choice", "Level"]) {
      const el = getByLabelText(label);
      el.focus();
      expect(pressA(el)).toBe(false);
      expect(document.activeElement).toBe(getByText("Seen it 2000"));
    }
  });

  it("is still ignored in a text input or an input of unknown type (P107)", () => {
    const { getByLabelText } = render(<Harness />);
    for (const label of ["Name", "Odd"]) {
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

  it("is ignored while the non-modal Rules drawer is open, wherever focus is (review)", () => {
    const drawer = document.createElement("div");
    drawer.className = "drawer rules-drawer";
    drawer.setAttribute("role", "dialog");
    drawer.setAttribute("aria-modal", "false");
    drawer.innerHTML = "<button>New rule</button>";
    document.body.appendChild(drawer);
    try {
      render(<Harness />);
      const inDrawer = drawer.querySelector("button")!;
      inDrawer.focus();
      expect(pressA(inDrawer)).toBe(true);
      expect(document.activeElement).toBe(inDrawer);
      inDrawer.blur();
      expect(pressA()).toBe(true);
      expect(document.activeElement).toBe(document.body);
    } finally {
      drawer.remove();
    }
  });

  it("is ignored with focus inside an inline dialog, but works outside it (review)", () => {
    const card = document.createElement("div");
    card.setAttribute("role", "dialog");
    card.innerHTML = "<button>Allow</button>";
    document.body.appendChild(card);
    try {
      const { getByText } = render(<Harness />);
      const allow = card.querySelector("button")!;
      allow.focus();
      expect(pressA(allow)).toBe(true);
      expect(document.activeElement).toBe(allow);
      allow.blur();
      pressA();
      expect(document.activeElement).toBe(getByText("Seen it 2000"));
    } finally {
      card.remove();
    }
  });

  it("works on a non-Latin layout: the A key by its code (review)", () => {
    const { getByText } = render(<Harness />);
    expect(pressA(document.body, { key: "ש", code: "KeyA" })).toBe(false);
    expect(document.activeElement).toBe(getByText("Seen it 2000"));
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
