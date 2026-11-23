import { useUiSoundsEnabled } from "./uiSounds";

/** "UI sounds" on the phone's alerts screen (P43): the soft chimes for Seen it and a joined phone. Alarms are not affected. */
export function UiSoundsSwitch() {
  const [on, setOn] = useUiSoundsEnabled();
  return (
    <label className="ui-sounds-switch">
      <input type="checkbox" role="switch" className="switch" checked={on} onChange={(e) => setOn(e.target.checked)} />
      UI sounds
    </label>
  );
}
