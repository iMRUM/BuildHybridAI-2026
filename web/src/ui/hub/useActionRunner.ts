// Wires the P12 action runner to the hub's router and sources.
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { usingEmulators } from "../../firebase/app";
import { toPhoneUrl } from "../../actions/phoneUrl";
import { sharedPlayer, type SoundPlayer, type SoundRef } from "../../actions/player";
import { createActionRunner, readAloudSetting, type ActionRunner, type PhoneTarget, type RunnerDeps } from "../../actions/runner";
import { browserKV } from "../../inference/router/cap";
import { sharedSpeech } from "../../voice";
import { firebaseSoundResolver } from "../../actions/soundsRepo";
import { joinOrigin } from "../../sources/webrtc/pairing";
import type { LiveSource } from "../../sources/types";
import type { HubRouter } from "./routerPort";
import type { HubSourceManager } from "./useHubSources";

type Sendable = LiveSource & { send: PhoneTarget["send"] };
const canSend = (s: LiveSource): s is Sendable => s.kind === "webrtc" && typeof (s as Partial<Sendable>).send === "function";

export type UseActionRunnerOpts = {
  router: HubRouter;
  manager: Pick<HubSourceManager, "list">;
  hid: string;
  player?: SoundPlayer;
  resolve?: (id: string) => Promise<SoundRef>;
  speech?: RunnerDeps["speech"];
};

/** One runner per router: subscribes to confirmed events and disposes on unmount or router change. */
export function useActionRunner({ router, manager, hid, player: injectedPlayer, resolve: injectedResolve, speech: injectedSpeech }: UseActionRunnerOpts): ActionRunner | null {
  const player = injectedPlayer ?? sharedPlayer();
  const resolve = useMemo(() => injectedResolve ?? firebaseSoundResolver(hid), [injectedResolve, hid]);
  const [runner, setRunner] = useState<ActionRunner | null>(null);
  // Read at call time, so an unmemoized manager doesn't rebuild the runner (and its siren) on every render.
  const managerRef = useRef(manager);
  managerRef.current = manager;

  useEffect(() => {
    if (!router.onConfirmed) return;
    const r = createActionRunner({
      player,
      resolve,
      phones: () =>
        managerRef.current
          .list()
          .filter(canSend)
          .map((s) => ({ id: s.id, name: s.name, send: (cmd) => s.send(cmd) })),
      hubSourceIds: () =>
        managerRef.current
          .list()
          .filter((s) => s.kind === "local" || s.kind === "file")
          .map((s) => s.id),
      mute: (ids, until) => router.muteAudio?.(ids, until),
      // Lazy: the TTS model is created on the first phrase, not when the hub opens.
      speech: { get: (text) => (injectedSpeech ?? sharedSpeech()).get(text) },
      readCriticalAloud: () => readAloudSetting(browserKV()).get(),
      toPhoneUrl: (url) => toPhoneUrl(url, { emulator: usingEmulators, joinOrigin: joinOrigin() }),
    });
    const off = router.onConfirmed((e) => void r.handle(e));
    setRunner(r);
    return () => {
      off();
      r.dispose();
      setRunner((cur) => (cur === r ? null : cur));
    };
  }, [router, player, resolve, injectedSpeech]);

  return runner;
}

/** Re-renders when the player's on/blocked state changes. */
export function usePlayerState(player: SoundPlayer): "on" | "blocked" {
  return useSyncExternalStore(
    (cb) => player.onState(cb),
    () => player.state(),
  );
}

/** Re-renders on every runner change (siren, log). */
export function useRunnerTick(runner: ActionRunner | null): number {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!runner) return;
    return runner.subscribe(() => setTick((n) => n + 1));
  }, [runner]);
  return tick;
}
