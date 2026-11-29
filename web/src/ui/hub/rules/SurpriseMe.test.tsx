import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BUILTINS } from "../../../rules/builtins";
import type { BuiltinRule, Source } from "../../../rules/model";
import { CustomEditor } from "./CustomEditor";
import type { RulesRepo } from "./rulesRepoPort";
import { useSurprise } from "./SurpriseMe";
import type { WriteResult } from "./writeRule";

const cam: Source = { id: "s1", name: "Kitchen cam", room: "Kitchen", kind: "local", modalities: ["video"] };
const rule = (id: string) => ({ ...BUILTINS.find((b) => b.id === id)!, enabled: false }) as BuiltinRule;
const three = [rule("stove-left-on"), rule("glass-breaking"), rule("call-for-help")];
const repo = (): RulesRepo => ({
  setBuiltinOverride: vi.fn(async () => {}),
  resetBuiltinOverride: vi.fn(async () => {}),
  createCustomRule: vi.fn(async () => "new"),
  updateCustomRule: vi.fn(async () => {}),
  deleteCustomRule: vi.fn(async () => {}),
});

afterEach(() => vi.restoreAllMocks());

describe("useSurprise (P88)", () => {
  it("shows every unused rule once before any repeats", () => {
    const { result } = renderHook(() => useSurprise(three));
    const seen: string[] = [];
    for (let i = 0; i < 3; i++) {
      act(() => result.current.next());
      seen.push(result.current.current!.id);
    }
    expect(new Set(seen).size).toBe(3);
    act(() => result.current.next());
    expect(result.current.current!.id).not.toBe(seen[2]);
  });

  it("with one rule, pressing again shows it again", () => {
    const { result } = renderHook(() => useSurprise([three[0]]));
    act(() => result.current.next());
    act(() => result.current.next());
    expect(result.current.current!.id).toBe("stove-left-on");
  });

  it("never shows a rule that is no longer unused", () => {
    const { result, rerender } = renderHook(({ list }) => useSurprise(list), { initialProps: { list: three } });
    act(() => result.current.next());
    const first = result.current.current!.id;
    const rest = three.filter((r) => r.id !== first);
    rerender({ list: rest });
    expect(result.current.current).toBeNull();
    for (let i = 0; i < 6; i++) {
      act(() => result.current.next());
      expect(result.current.current!.id).not.toBe(first);
    }
  });
});

describe("Surprise me in the rule box (P88)", () => {
  function setup(collection: BuiltinRule[], onAddCollection = vi.fn(async () => {})) {
    render(
      <CustomEditor
        rule={null}
        repo={repo()}
        sources={[cam]}
        uploads={[]}
        writer={vi.fn()}
        collection={collection}
        onAddCollection={onAddCollection}
        onDone={vi.fn()}
      />,
    );
    return onAddCollection;
  }
  const surprise = () => screen.getByRole("button", { name: "Surprise me" });

  it("shows an unused collection rule as a card: summary, where, severity", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    setup([rule("glass-breaking")]);
    fireEvent.click(surprise());
    const card = screen.getByRole("region", { name: "Glass breaking or loud crash" });
    expect(card).toHaveTextContent("Glass breaking, or a loud crash.");
    expect(card).toHaveTextContent("Cloud (sound)");
    expect(card).toHaveTextContent("Warning");
  });

  it("Add rule adds that collection rule", async () => {
    const onAdd = setup([rule("stove-left-on")]);
    fireEvent.click(surprise());
    fireEvent.click(screen.getByRole("button", { name: "Add rule" }));
    await waitFor(() => expect(onAdd).toHaveBeenCalledWith("stove-left-on"));
  });

  it("a failed Add says so on the card", async () => {
    setup([rule("stove-left-on")], vi.fn(async () => Promise.reject(new Error("denied"))));
    fireEvent.click(surprise());
    fireEvent.click(screen.getByRole("button", { name: "Add rule" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't add Stove left on: denied");
  });

  it("Make it my own puts the sentence in the box and closes the card", () => {
    setup([rule("stove-left-on")]);
    fireEvent.click(surprise());
    fireEvent.click(screen.getByRole("button", { name: "Make it my own" }));
    expect(document.getElementById("rule-describe")).toHaveValue("A stove burner is on and nobody has been in the room for a while.");
    expect(screen.queryByRole("region", { name: "Stove left on" })).toBeNull();
  });

  it("Generate clears the Surprise card, so one card asks for the next step (hosted check)", () => {
    render(
      <CustomEditor
        rule={null}
        repo={repo()}
        sources={[cam]}
        uploads={[]}
        writer={vi.fn(() => new Promise<WriteResult>(() => {}))}
        collection={[rule("stove-left-on")]}
        onAddCollection={vi.fn(async () => {})}
        onDone={vi.fn()}
      />,
    );
    fireEvent.click(surprise());
    expect(screen.getByRole("region", { name: "Stove left on" })).toBeInTheDocument();
    fireEvent.change(document.getElementById("rule-describe")!, { target: { value: "dog on the sofa" } });
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));
    expect(screen.queryByRole("region", { name: "Stove left on" })).toBeNull();
  });

  it("with the whole collection in use it is disabled and says why", () => {
    setup([]);
    expect(surprise()).toBeDisabled();
    expect(screen.getByText("Every rule in the collection is already in use.")).toBeInTheDocument();
  });
});
