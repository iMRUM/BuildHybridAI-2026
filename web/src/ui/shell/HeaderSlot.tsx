// One header for every screen (P78): a screen can put its own controls into it (the hub's model
// status, Sound, Rules, + Add a camera) instead of drawing a second bar under it.
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

type Slot = {
  el: HTMLElement | null;
  set: (el: HTMLElement | null) => void;
  /** Items a screen adds to the header menu's "Settings" group (the hub's sound switches). */
  settings: ReactNode;
  setSettings: (items: ReactNode) => void;
};
// undefined: no header around this screen (a test, a debug page): the controls render in place.
const SlotCtx = createContext<Slot | undefined>(undefined);

export function HeaderSlotProvider({ children }: { children: ReactNode }) {
  const [el, set] = useState<HTMLElement | null>(null);
  const [settings, setSettings] = useState<ReactNode>(null);
  return <SlotCtx.Provider value={{ el, set, settings, setSettings }}>{children}</SlotCtx.Provider>;
}

/** Where the header shows a screen's controls. */
export function HeaderSlot() {
  const slot = useContext(SlotCtx);
  return <span className="header-slot" ref={slot?.set} />;
}

/** Renders `children` into the header's slot (nothing until it has mounted); in place without a header. */
export function HeaderPortal({ children }: { children: ReactNode }) {
  const slot = useContext(SlotCtx);
  if (!slot) return <>{children}</>;
  return slot.el ? createPortal(children, slot.el) : null;
}

/** The Settings group of the header's menu: what a screen puts there (nothing, on screens with no settings). */
export function useHeaderSettings(): ReactNode {
  return useContext(SlotCtx)?.settings ?? null;
}

/** Puts `items` in the header menu's Settings group while this screen is shown. Pass a stable element. */
export function HeaderSettings({ children }: { children: ReactNode }) {
  const slot = useContext(SlotCtx);
  const setSettings = slot?.setSettings;
  useEffect(() => {
    setSettings?.(children);
    return () => setSettings?.(null);
  }, [setSettings, children]);
  return null;
}
