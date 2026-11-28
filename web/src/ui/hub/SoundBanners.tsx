import { useState } from "react";
import type { SoundPlayer } from "../../actions/player";
import { readAloudSetting, type ActionRunner } from "../../actions/runner";
import { browserKV, type KV } from "../../inference/router/cap";
import { usePlayerState, useRunnerTick } from "./useActionRunner";
import { Menu, MenuCheck, MenuItem, MenuRow } from "../shell/Menu";

/**
 * "Siren sounding" for the status strip. Hidden while an alarm tile carries Stop siren itself
 * (`onTile`), so the control sits beside the alarm it belongs to.
 */
export function SirenNotice({ player, runner, onTile = false }: { player: SoundPlayer; runner: ActionRunner | null; onTile?: boolean }) {
  const state = usePlayerState(player);
  useRunnerTick(runner);
  const siren = runner?.siren() ?? null;
  if (!siren || onTile) return null;
  return (
    <p className="banner error" role="alert">
      Siren sounding{state === "blocked" ? " (waiting for sound to be turned on)" : ""}.{" "}
      <button onClick={() => runner?.stopSiren()}>Stop siren</button>
    </p>
  );
}

/**
 * "Sound is off" (autoplay blocked) as a small chip on the status strip's first line, so it leaves
 * without moving anything when the first click turns sound on.
 */
export function SoundOffChip({ player }: { player: SoundPlayer }) {
  const state = usePlayerState(player);
  if (state !== "blocked") return null;
  return (
    <p className="status-sound">
      <SpeakerIcon on={false} /> Sound is off in this tab.{" "}
      <button className="link" onClick={() => void player.unlock().catch(() => {})}>
        Turn sound on
      </button>
    </p>
  );
}

/** Both, for a screen without the strip's layout. */
export function SoundBanners({ player, runner }: { player: SoundPlayer; runner: ActionRunner | null }) {
  return (
    <>
      <SirenNotice player={player} runner={runner} />
      <SoundOffChip player={player} />
    </>
  );
}

/** The hub's "Read critical alerts aloud" switch (P35), kept per hub browser. */
export function ReadAloudToggle({ kv }: { kv?: KV }) {
  const [setting] = useState(() => readAloudSetting(kv ?? browserKV()));
  const [on, setOn] = useState(() => setting.get());
  return (
    <label className="menu-check" title="Say critical alerts out loud on this hub before the siren.">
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

/** "Read critical alerts aloud" as a switch item in the Sound menu (final review I4: no checkbox inside a menu). */
function ReadAloudItem({ kv }: { kv?: KV }) {
  const [setting] = useState(() => readAloudSetting(kv ?? browserKV()));
  const [on, setOn] = useState(() => setting.get());
  return (
    <MenuCheck
      checked={on}
      onChange={(v) => {
        setting.set(v);
        setOn(v);
      }}
    >
      Read critical alerts aloud
    </MenuCheck>
  );
}

/**
 * The hub's one Sound menu (P78): whether this tab can play alarms (and a way to turn it on), and
 * "Read critical alerts aloud". The button shows the state at a glance.
 */
export function SoundMenu({ player, kv }: { player: SoundPlayer; kv?: KV }) {
  const state = usePlayerState(player);
  const on = state === "on";
  return (
    <Menu
      label="Sound"
      className="sound-menu"
      buttonLabel={
        // The state itself is on the status strip; the button only opens the settings.
        <>
          <SpeakerIcon on={on} /> Sound ▾
        </>
      }
    >
      <MenuRow>
        <span className="muted small">
          {on ? "This tab can play alarms and rule sounds." : "Alarms and sounds can't play in this tab yet."}
        </span>
      </MenuRow>
      {!on && <MenuItem onSelect={() => void player.unlock().catch(() => {})}>Turn sound on</MenuItem>}
      <ReadAloudItem kv={kv} />
    </Menu>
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
