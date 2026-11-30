import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FrameRunner } from "../../../inference/router/deviceModel";
import type { CustomRuleInput } from "../../../rules/model";
import type { LiveSource, LiveSourceStatus } from "../../../sources/types";
import { newDraft } from "./draft";
import { RuleTestPanel } from "./RuleTestPanel";
import { useRuleTest, type GrabFrame } from "./useRuleTest";

vi.mock("../../../firebase/app", () => ({ app: {}, db: {} }));

function src(id: string, name: string, status: LiveSourceStatus = "live", modalities: ("video" | "audio")[] = ["video"]): LiveSource {
  return {
    id,
    name,
    room: "Kitchen",
    kind: "local",
    modalities,
    status: () => status,
    start: vi.fn(async () => ({}) as MediaStream),
    stop: vi.fn(),
    onStatus: () => () => {},
  };
}

const reply = (match: boolean, confidence: number, note = "grey cat on counter") =>
  JSON.stringify({ answers: [{ q: 1, match, confidence, note }], peopleVisible: 0 });

let urls: string[] = [];
beforeEach(() => {
  urls = [];
  URL.createObjectURL = vi.fn(() => {
    urls.push(`blob:${urls.length}`);
    return urls[urls.length - 1];
  });
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => vi.restoreAllMocks());

const grab: GrabFrame = vi.fn(async () => new Blob(["x"], { type: "image/jpeg" }));
const cam = src("s1", "Kitchen cam");

function hook(runner: FrameRunner, g: GrabFrame = grab, clock = [1000, 2900]) {
  let i = 0;
  return renderHook(() => useRuleTest({ runner: () => runner, grab: g, now: () => clock[Math.min(i++, clock.length - 1)] }));
}

describe("useRuleTest", () => {
  it("reports a match with the draft's sentence in the prompt", async () => {
    const runner = vi.fn<FrameRunner>(async () => ({ text: reply(true, 0.86), tokens: null }));
    const { result } = hook(runner);
    await act(async () => result.current.run(cam, "A cat on the kitchen counter"));
    expect(result.current.result).toEqual({
      status: "done",
      match: true,
      confidence: 0.86,
      note: "grey cat on counter",
      latencyMs: 1900,
      personPresent: false,
      imageUrl: "blob:0",
    });
    expect(runner.mock.calls[0][0].prompt).toContain("1. A cat on the kitchen counter");
    // P101: the test's one question pins Nano's answer count, like the hub's checks.
    expect(runner.mock.calls[0][0].questions).toBe(1);
  });

  it("a match below the threshold counts as no match", async () => {
    const { result } = hook(async () => ({ text: reply(true, 0.3), tokens: null }));
    await act(async () => result.current.run(cam, "cat"));
    expect(result.current.result).toMatchObject({ status: "done", match: false });
  });

  it("an unreadable reply is an error", async () => {
    const { result } = hook(async () => ({ text: "nope", tokens: null }));
    await act(async () => result.current.run(cam, "cat"));
    expect(result.current.result).toEqual({ status: "error", message: "Nano gave an answer we couldn't read. Try again." });
  });

  it("a failing runner is an error", async () => {
    const { result } = hook(async () => {
      throw new Error("model busy");
    });
    await act(async () => result.current.run(cam, "cat"));
    expect(result.current.result).toEqual({ status: "error", message: "Nano is busy or failed: model busy. Try again." });
  });

  it("a camera without a picture is an error", async () => {
    const g: GrabFrame = async () => {
      throw new Error("This camera has no picture yet.");
    };
    const { result } = hook(async () => ({ text: reply(true, 1), tokens: null }), g);
    await act(async () => result.current.run(cam, "cat"));
    expect(result.current.result).toEqual({ status: "error", message: "This camera has no picture yet." });
  });

  it("ignores a second run while one is in flight, and drops a late result after unmount", async () => {
    let finish!: (v: { text: string; tokens: null }) => void;
    const runner = vi.fn<FrameRunner>(() => new Promise((r) => (finish = r)));
    const { result, unmount } = hook(runner);
    await act(async () => {
      void result.current.run(cam, "cat");
    });
    await act(async () => {
      void result.current.run(cam, "cat");
    });
    expect(runner).toHaveBeenCalledTimes(1);
    expect(result.current.result.status).toBe("running");
    unmount();
    await act(async () => finish({ text: reply(true, 0.9), tokens: null }));
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:0");
  });
});

function panel(draft: CustomRuleInput, live: LiveSource[], nano: Parameters<typeof RuleTestPanel>[0]["nano"], runner?: FrameRunner) {
  const Wrap = () => {
    const test = useRuleTest({ runner: () => runner ?? (async () => ({ text: reply(true, 0.86), tokens: null })), grab, now: () => 0 });
    return <RuleTestPanel draft={draft} liveSources={live} nano={nano} test={test} />;
  };
  return render(<Wrap />);
}

describe("RuleTestPanel", () => {
  const draft = { ...newDraft(), detect: "A cat on the kitchen counter" };

  it("is disabled while Nano is not ready, with the reason", () => {
    panel(draft, [cam], { state: "downloading", progress: 40 });
    expect(screen.getByRole("button", { name: "Test now" })).toBeDisabled();
    expect(screen.getByText(/On-device AI isn't ready on this hub \(downloading 40%\)/)).toBeInTheDocument();
  });

  it("asks for a camera when none is live", () => {
    panel(draft, [src("s9", "Off cam", "idle"), src("m1", "Mic", "live", ["audio"])], { state: "available" });
    expect(screen.getByText("Start a camera to test this rule.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Test now" })).toBeNull();
  });

  it("lists only live video sources and shows the on-device result", async () => {
    panel(draft, [cam, src("s2", "Hall cam"), src("s3", "Off cam", "idle")], { state: "available" });
    const select = screen.getByLabelText("Camera to test");
    expect([...(select as HTMLSelectElement).options].map((o) => o.text)).toEqual(["Kitchen cam", "Hall cam"]);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Test now" })));
    expect(screen.getByText("Match")).toBeInTheDocument();
    expect(screen.getByText(/0\.86 confidence/)).toBeInTheDocument();
    expect(screen.getByText(/grey cat on counter/)).toBeInTheDocument();
    expect(screen.getByText(/On-device Gemini Nano · 0\.0 s · this frame stayed on this laptop/)).toBeInTheDocument();
  });

  it("needs a sentence before testing", () => {
    panel({ ...draft, detect: " " }, [cam], { state: "available" });
    expect(screen.getByRole("button", { name: "Test now" })).toBeDisabled();
  });
});
