import { useState } from "react";
import type { SoundPlayer } from "../../actions/player";
import { readAloudSetting, type ActionRunner } from "../../actions/runner";
import { browserKV, type KV } from "../../inference/router/cap";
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

/** The hub's "Read critical alerts aloud" switch (P35), kept per hub browser. */
export function ReadAloudToggle({ kv }: { kv?: KV }) {
  const [setting] = useState(() => readAloudSetting(kv ?? browserKV()));
  const [on, setOn] = useState(() => setting.get());
  return (
    <label className="pill" title="Say critical alerts out loud on this hub before the siren.">
      <input
        type="checkbox"
        checked={on}
        onChange={(e) => {
          setting.set(e.target.checked);
          setOn(e.target.checked);
        }}
      />{" "}
      Read critical alerts aloud
    </label>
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
