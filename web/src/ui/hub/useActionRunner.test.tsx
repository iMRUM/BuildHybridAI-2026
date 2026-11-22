import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import type { ActionRunner } from "../../actions/runner";
import type { Rule } from "../../rules/model";
import type { LiveSource } from "../../sources/types";
import { fakeRouter } from "./fakeRouter";
import { rule } from "./fixtures.test-util";
import { SoundBanners } from "./SoundBanners";
import { SoundsPanel } from "./SoundsPanel";
import { fakePlayer, fakeSoundsRepo, resolveBuiltin } from "./soundFakes.test-util";
import { CRITICAL_TEST, SPEAK_TEST, TEST_RULE_NAME, TestActionsPanel } from "./TestActionsPanel";
import { useActionRunner } from "./useActionRunner";

const hubCam = { id: "cam", name: "Laptop cam", room: "Kitchen", kind: "local", modalities: ["video", "audio"] } as unknown as LiveSource;
const phone = (send = vi.fn(async () => ({ type: "played", durationMs: 1000 }))) =>
  ({ id: "ph", name: "Pixel", room: "Kitchen", kind: "webrtc", modalities: ["video"], send }) as unknown as LiveSource & { send: typeof send };

const barkRule = (on: "detecting" | "hub" | "all"): Rule => rule({ name: "Cat", actions: [{ type: "sound", sound: "bark", on }] });

describe("useActionRunner", () => {
  it("routes a confirmed event from the router to the detecting phone", async () => {
    const router = fakeRouter();
    const ph = phone();
    const { player } = fakePlayer(true);
    const { result } = renderHook(() =>
      useActionRunner({ router, manager: { list: () => [hubCam, ph] }, hid: "h", player, resolve: resolveBuiltin }),
    );
    await waitFor(() => expect(result.current).not.toBeNull());
    act(() => router.emitConfirmed({ eventId: "e1", rule: barkRule("detecting"), source: ph, at: 1 }));
    await waitFor(() => expect(ph.send).toHaveBeenCalledWith(expect.objectContaining({ type: "play-sound", sound: "bark" })));
    await waitFor(() => expect(result.current!.log()[0]).toMatchObject({ device: "Pixel", result: "played" }));
  });

  it("mutes the hub's own sources through the router when the hub plays", async () => {
    const router = fakeRouter();
    const { player } = fakePlayer(true);
    const { result } = renderHook(() =>
      useActionRunner({ router, manager: { list: () => [hubCam] }, hid: "h", player, resolve: resolveBuiltin }),
    );
    await waitFor(() => expect(result.current).not.toBeNull());
    act(() => router.emitConfirmed({ eventId: "e1", rule: barkRule("hub"), source: hubCam, at: 1 }));
    await waitFor(() => expect(result.current!.log()[0]).toMatchObject({ device: "Hub", result: "played" }));
    expect(router.muted.some((m) => m.sourceIds.includes("cam"))).toBe(true);
  });

  it("unsubscribes on unmount", async () => {
    const router = fakeRouter();
    const { player } = fakePlayer(true);
    const ph = phone();
    const { result, unmount } = renderHook(() =>
      useActionRunner({ router, manager: { list: () => [ph] }, hid: "h", player, resolve: resolveBuiltin }),
    );
    await waitFor(() => expect(result.current).not.toBeNull());
    unmount();
    router.emitConfirmed({ eventId: "e2", rule: barkRule("detecting"), source: ph, at: 1 });
    await new Promise((r) => setTimeout(r, 10));
    expect(ph.send).not.toHaveBeenCalled();
  });
});

describe("SoundBanners", () => {
  it("shows the sound-off banner while blocked and unlocks on click", async () => {
    const { player, ctx } = fakePlayer(false);
    render(<SoundBanners player={player} runner={null} />);
    expect(screen.getByText(/Sound is off in this tab: alarms and sounds can't play here\./)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Turn sound on" }));
    await waitFor(() => expect(ctx.resume).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByText(/Sound is off/)).not.toBeInTheDocument());
  });

  it("shows Stop siren while a siren sounds", () => {
    const { player } = fakePlayer(true);
    const runner = {
      siren: () => ({ eventIds: ["e1"], until: 1 }),
      stopSiren: vi.fn(),
      subscribe: () => () => {},
    } as unknown as ActionRunner;
    render(<SoundBanners player={player} runner={runner} />);
    fireEvent.click(screen.getByRole("button", { name: "Stop siren" }));
    expect(runner.stopSiren).toHaveBeenCalled();
  });
});

describe("SoundsPanel", () => {
  const big = () => new File([new Uint8Array(2 * 1024 * 1024)], "big.mp3", { type: "audio/mpeg" });

  it("rejects a 2 MB file before uploading", async () => {
    const repo = fakeSoundsRepo();
    const { player } = fakePlayer(true);
    render(<SoundsPanel hid="h" uid="h" canEdit player={player} resolve={resolveBuiltin} repo={repo} />);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Dog" } });
    fireEvent.change(screen.getByLabelText("File"), { target: { files: [big()] } });
    fireEvent.click(screen.getByRole("button", { name: "Upload sound" }));
    expect(await screen.findByText("The file is too big: sounds must be under 1 MB.")).toBeInTheDocument();
    expect(repo.upload).not.toHaveBeenCalled();
  });

  it("uploads a valid file", async () => {
    const repo = fakeSoundsRepo();
    const { player } = fakePlayer(true);
    render(<SoundsPanel hid="h" uid="u" canEdit player={player} resolve={resolveBuiltin} repo={repo} />);
    const f = new File([new Uint8Array(10)], "dog.mp3", { type: "audio/mpeg" });
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Dog" } });
    fireEvent.change(screen.getByLabelText("File"), { target: { files: [f] } });
    fireEvent.click(screen.getByRole("button", { name: "Upload sound" }));
    await waitFor(() => expect(repo.upload).toHaveBeenCalledWith("h", "u", f, "Dog"));
  });

  it("hides upload and delete without edit rights", () => {
    const { player } = fakePlayer(true);
    render(<SoundsPanel hid="h" uid="h" canEdit={false} player={player} resolve={resolveBuiltin} repo={fakeSoundsRepo()} />);
    expect(screen.getByText("Bark")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Upload sound" })).not.toBeInTheDocument();
  });
});

describe("TestActionsPanel", () => {
  it("creates the cat test rule with the picked sound on the detecting device", async () => {
    const createRule = vi.fn(async () => "r9");
    render(<TestActionsPanel hid="h" runner={null} sources={[hubCam]} uploads={[]} createRule={createRule} />);
    fireEvent.change(screen.getByLabelText("Sound"), { target: { value: "clap" } });
    fireEvent.click(screen.getByRole("button", { name: "Create test rule" }));
    await waitFor(() =>
      expect(createRule).toHaveBeenCalledWith(
        expect.objectContaining({
          name: TEST_RULE_NAME,
          sources: "all",
          cooldownSec: 30,
          confirmInCloud: false,
          actions: [{ type: "sound", sound: "clap", on: "detecting" }],
        }),
      ),
    );
  });

  it("simulates a fall on the chosen source and reports the event (P34)", async () => {
    const onSimulateFall = vi.fn(async () => "e9");
    render(<TestActionsPanel hid="h" runner={null} sources={[hubCam]} uploads={[]} onSimulateFall={onSimulateFall} />);
    fireEvent.click(screen.getByRole("button", { name: "Simulate a fall" }));
    await waitFor(() => expect(onSimulateFall).toHaveBeenCalledWith(expect.objectContaining({ id: "cam" })));
    expect(await screen.findByText(/Fall event e9 written; checking in on Laptop cam/)).toBeTruthy();
  });

  it("hides the fall button without a simulator", () => {
    render(<TestActionsPanel hid="h" runner={null} sources={[hubCam]} uploads={[]} />);
    expect(screen.queryByRole("button", { name: "Simulate a fall" })).toBeNull();
  });

  it("fires a synthetic event at the runner", () => {
    const handle = vi.fn(async () => {});
    const runner = { handle, log: () => [], subscribe: () => () => {} } as unknown as ActionRunner;
    render(<TestActionsPanel hid="h" runner={runner} sources={[hubCam]} uploads={[]} now={() => 42} />);
    fireEvent.click(screen.getByRole("button", { name: "Fire test action" }));
    expect(handle).toHaveBeenCalledWith(
      expect.objectContaining({ eventId: "test-42", source: expect.objectContaining({ id: "cam" }) }),
    );
  });

  it("creates and fires the spoken phrase test", async () => {
    const createRule = vi.fn(async () => "r9");
    const handle = vi.fn(async () => {});
    const runner = { handle, log: () => [], subscribe: () => () => {} } as unknown as ActionRunner;
    render(<TestActionsPanel hid="h" runner={runner} sources={[hubCam]} uploads={[]} createRule={createRule} now={() => 42} />);
    fireEvent.change(screen.getByLabelText("Sound"), { target: { value: SPEAK_TEST } });
    fireEvent.click(screen.getByRole("button", { name: "Create test rule" }));
    await waitFor(() =>
      expect(createRule).toHaveBeenCalledWith(
        expect.objectContaining({ actions: [{ type: "speak", text: "Off the counter!", on: "detecting" }] }),
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: "Fire test action" }));
    expect(handle).toHaveBeenLastCalledWith(
      expect.objectContaining({ rule: expect.objectContaining({ actions: [{ type: "speak", text: "Off the counter!", on: "detecting" }] }) }),
    );
  });

  it("fires a critical test event with alert text and a siren", () => {
    const handle = vi.fn(async () => {});
    const runner = { handle, log: () => [], subscribe: () => () => {} } as unknown as ActionRunner;
    render(<TestActionsPanel hid="h" runner={runner} sources={[hubCam]} uploads={[]} now={() => 42} />);
    fireEvent.change(screen.getByLabelText("Sound"), { target: { value: CRITICAL_TEST } });
    fireEvent.click(screen.getByRole("button", { name: "Fire test action" }));
    expect(handle).toHaveBeenLastCalledWith(
      expect.objectContaining({
        alertText: expect.stringContaining("Smoke"),
        rule: expect.objectContaining({ severity: "critical", actions: [{ type: "siren" }] }),
      }),
    );
  });
});
