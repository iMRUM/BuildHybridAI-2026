// Quiet UI sounds (P43, brief §1 amendment): a soft chime for "Seen it" and when a phone joins.
// Phone screens only: never on the hub (only rule actions and alarms sound there) and never on a camera
// node (its mic could hear the chime as a detection). Never over an alarm, a sound action or a spoken
// alert, and off with one switch on the alerts screen.
import { useCallback, useState } from "react";
import { sharedPlayer, type SoundPlayer } from "../actions/player";

export type UiSound = "seen-it" | "phone-joined";

export const UI_SOUNDS_KEY = "hg.uiSounds";

export type UiSoundDeps = {
  player: Pick<SoundPlayer, "play" | "isBusy">;
  path: () => string;
};

const defaults = (): UiSoundDeps => ({ player: sharedPlayer(), path: () => window.location.pathname });

export function uiSoundsEnabled(): boolean {
  try {
    return localStorage.getItem(UI_SOUNDS_KEY) !== "off";
  } catch {
    return true;
  }
}

const silentRoute = (p: string) => /^\/(hub|node)(\/|$)/.test(p);

export function playUiSound(name: UiSound, deps: UiSoundDeps = defaults()): void {
  if (!uiSoundsEnabled() || silentRoute(deps.path()) || deps.player.isBusy()) return;
  void deps.player.play({ id: `ui:${name}`, url: `/sounds/ui/${name}.mp3` }).catch(() => {});
}

/** The "UI sounds" switch: on by default, remembered on this device. */
export function useUiSoundsEnabled(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(uiSoundsEnabled);
  const set = useCallback((v: boolean) => {
    try {
      localStorage.setItem(UI_SOUNDS_KEY, v ? "on" : "off");
    } catch {
      // private mode: the switch still works for this visit
    }
    setOn(v);
  }, []);
  return [on, set];
}
