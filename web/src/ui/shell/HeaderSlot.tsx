// One header for every screen (P78): a screen can put its own controls into it (the hub's model
// status, Sound, Rules, + Add a camera) instead of drawing a second bar under it.
import { createContext, useContext, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

type Slot = { el: HTMLElement | null; set: (el: HTMLElement | null) => void };
// undefined: no header around this screen (a test, a debug page): the controls render in place.
const SlotCtx = createContext<Slot | undefined>(undefined);

export function HeaderSlotProvider({ children }: { children: ReactNode }) {
  const [el, set] = useState<HTMLElement | null>(null);
  return <SlotCtx.Provider value={{ el, set }}>{children}</SlotCtx.Provider>;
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
