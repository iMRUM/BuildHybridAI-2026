import type { SoundPlayer } from "../../actions/player";
import type { ActionRunner } from "../../actions/runner";
import { usePlayerState, useRunnerTick } from "./useActionRunner";

/** "Sound is off" (autoplay blocked) and "Siren sounding" banners for the hub. */
export function SoundBanners({ player, runner }: { player: SoundPlayer; runner: ActionRunner | null }) {
  const state = usePlayerState(player);
  useRunnerTick(runner);
  const siren = runner?.siren() ?? null;
  return (
    <>
      {siren && (
        <p className="banner error" role="alert">
          Siren sounding{state === "blocked" ? " (waiting for sound to be turned on)" : ""}.{" "}
          <button onClick={() => runner?.stopSiren()}>Stop siren</button>
        </p>
      )}
      {state === "blocked" && (
        <p className="banner warn">
          Sound is off in this tab: alarms and sounds can't play here.{" "}
          <button onClick={() => void player.unlock().catch(() => {})}>Turn sound on</button>
        </p>
      )}
    </>
  );
}

export function SoundIndicator({ player }: { player: SoundPlayer }) {
  const state = usePlayerState(player);
  return state === "on" ? (
    <span className="pill pill-ok" title="This tab can play alarms and rule sounds.">
      🔊 Sound on
    </span>
  ) : (
    <span className="pill pill-warn" title="Click or press a key anywhere on the page to let this tab play alarms and rule sounds.">
      🔇 Sound off
    </span>
  );
}
