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
      <SpeakerIcon on /> Sound on
    </span>
  ) : (
    <span className="pill pill-warn" title="Click or press a key anywhere on the page to let this tab play alarms and rule sounds.">
      <SpeakerIcon on={false} /> Sound off
    </span>
  );
}

/** Drawn speaker (P43: no emoji; the muted glyph was red, and red is for danger only). */
function SpeakerIcon({ on }: { on: boolean }) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2.5 6h2.5l3.5-3v10l-3.5-3H2.5z" />
      {on ? <path d="M11 5.5a3.5 3.5 0 0 1 0 5M12.8 3.8a6 6 0 0 1 0 8.4" /> : <path d="M11 6l3.5 4M14.5 6L11 10" />}
    </svg>
  );
}
