import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { playUiSound, UI_SOUNDS_KEY, uiSoundsEnabled, useUiSoundsEnabled, type UiSoundDeps } from "./uiSounds";

function deps(over: Partial<UiSoundDeps> = {}) {
  const play = vi.fn(async () => ({ result: "played" as const, durationMs: 1 }));
  return { play, d: { player: { play, isBusy: () => false }, path: () => "/alerts", ...over } as UiSoundDeps };
}

beforeEach(() => localStorage.clear());

describe("UI sounds (P43)", () => {
  it("plays the named sound from /sounds/ui on a phone screen", () => {
    const { play, d } = deps();
    playUiSound("seen-it", d);
    expect(play).toHaveBeenCalledWith({ id: "ui:seen-it", url: "/sounds/ui/seen-it.mp3" });
  });

  it.each(["/hub", "/hub/x", "/node"])("never on %s", (p) => {
    const { play, d } = deps({ path: () => p });
    playUiSound("seen-it", d);
    expect(play).not.toHaveBeenCalled();
  });

  it("never over an alarm, a sound action or a spoken alert", () => {
    const { play, d } = deps({ player: { play: vi.fn(), isBusy: () => true } });
    playUiSound("phone-joined", d);
    expect(play).not.toHaveBeenCalled();
    expect(d.player.play).not.toHaveBeenCalled();
  });

  it("off when the switch is off; on by default", () => {
    expect(uiSoundsEnabled()).toBe(true);
    localStorage.setItem(UI_SOUNDS_KEY, "off");
    const { play, d } = deps();
    playUiSound("seen-it", d);
    expect(play).not.toHaveBeenCalled();
  });

  it("the switch hook persists the choice", () => {
    const { result } = renderHook(() => useUiSoundsEnabled());
    expect(result.current[0]).toBe(true);
    act(() => result.current[1](false));
    expect(result.current[0]).toBe(false);
    expect(localStorage.getItem(UI_SOUNDS_KEY)).toBe("off");
    act(() => result.current[1](true));
    expect(localStorage.getItem(UI_SOUNDS_KEY)).toBe("on");
  });
});
