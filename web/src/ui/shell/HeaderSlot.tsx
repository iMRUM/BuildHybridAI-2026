// One header for every screen (P78): a screen can put its own controls into it (the hub's model
// status, Sound, Rules, + Add a camera) instead of drawing a second bar under it.
import { createContext, useContext, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

const SlotCtx = createContext<{ el: HTMLElement | null; set: (el: HTMLElement | null) => void }>({
  el: null,
  set: () => undefined,
});

export function HeaderSlotProvider({ children }: { children: ReactNode }) {
  const [el, set] = useState<HTMLElement | null>(null);
  return <SlotCtx.Provider value={{ el, set }}>{children}</SlotCtx.Provider>;
}

/** Where the header shows a screen's controls. */
export function HeaderSlot() {
  const { set } = useContext(SlotCtx);
  return <span className="header-slot" ref={set} />;
}

/** Renders `children` into the header's slot (nothing until the header has mounted). */
export function HeaderPortal({ children }: { children: ReactNode }) {
  const { el } = useContext(SlotCtx);
  return el ? createPortal(children, el) : null;
}
