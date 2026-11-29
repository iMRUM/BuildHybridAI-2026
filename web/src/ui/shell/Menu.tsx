// A small popover menu (P78): the account menu, the hub's Sound menu, a tile's ⋯, a household member's ⋯.
// A button opens a list of items; from the keyboard focus moves to the first (from a tap, to the list, P89);
// arrows move between items, which stay out of the Tab order so Tab leaves the menu. Escape, a click
// or tap outside, tabbing away, or choosing an item closes it, and focus goes back to the button. It never
// navigates by itself, so the hub keeps monitoring.
import { createContext, useContext, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Link } from "react-router";

const CloseCtx = createContext<() => void>(() => undefined);
const ITEM = '[role="menuitem"]:not(:disabled), [role="menuitemcheckbox"]:not(:disabled), [role="menuitemradio"]:not(:disabled)';

export function Menu({
  label,
  buttonLabel,
  children,
  align = "end",
  className,
}: {
  label: string;
  buttonLabel: ReactNode;
  children: ReactNode;
  align?: "start" | "end";
  className?: string;
}) {
  // How it was opened (P89): from the keyboard focus goes to the first item; from a tap or click it goes to
  // the menu itself, so a stray Enter or tap never runs an item (on the hub that could stop monitoring).
  const [open, setOpen] = useState<false | "keyboard" | "pointer">(false);
  const root = useRef<HTMLSpanElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const id = useId();
  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) button.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    if (open === "keyboard") list.current?.querySelector<HTMLElement>(ITEM)?.focus();
    else list.current?.focus();
    const onDown = (e: Event) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    // pointerdown too: iOS Safari sends no mousedown for a tap on a non-clickable area.
    document.addEventListener("mousedown", onDown);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const onListKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const items = [...(list.current?.querySelectorAll<HTMLElement>(ITEM) ?? [])];
    if (items.length === 0) return;
    const at = items.indexOf(document.activeElement as HTMLElement);
    let next: number | null = null;
    if (e.key === "ArrowDown") next = (at + 1) % items.length;
    else if (e.key === "ArrowUp") next = at < 0 ? items.length - 1 : (at - 1 + items.length) % items.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = items.length - 1;
    if (next === null) return;
    e.preventDefault();
    items[next].focus();
  };

  return (
    <span
      className={`menu${className ? ` ${className}` : ""}`}
      ref={root}
      onBlur={(e) => {
        // Tabbing away closes it, so two menus never stack.
        if (open && !root.current?.contains(e.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <button
        ref={button}
        type="button"
        className="menu-button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open !== false}
        aria-controls={open ? id : undefined}
        // A keyboard Enter or Space clicks with detail 0; a mouse or touch click counts at least 1.
        onClick={(e) => setOpen((o) => (o ? false : e.detail === 0 ? "keyboard" : "pointer"))}
      >
        {buttonLabel}
      </button>
      {open && (
        <CloseCtx.Provider value={() => close(true)}>
          <div className={`menu-list menu-${align}`} role="menu" id={id} aria-label={label} ref={list} tabIndex={-1} onKeyDown={onListKey}>
            {children}
          </div>
        </CloseCtx.Provider>
      )}
    </span>
  );
}

export function MenuItem({
  onSelect,
  children,
  danger = false,
  disabled = false,
}: {
  onSelect: () => void;
  children: ReactNode;
  danger?: boolean;
  disabled?: boolean;
}) {
  const close = useContext(CloseCtx);
  return (
    <button
      type="button"
      role="menuitem"
      tabIndex={-1}
      className={`menu-item${danger ? " danger" : ""}`}
      disabled={disabled}
      onClick={() => {
        close();
        onSelect();
      }}
    >
      {children}
    </button>
  );
}

/** A menu item that is a switch (stays open when toggled). */
export function MenuCheck({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <button type="button" role="menuitemcheckbox" tabIndex={-1} aria-checked={checked} className="menu-item menu-check" onClick={() => onChange(!checked)}>
      <span className="menu-check-box" aria-hidden="true">
        {checked ? "✓" : ""}
      </span>
      {children}
    </button>
  );
}

/** One of a set of choices (P90, the theme): stays open when chosen, so the change can be seen. */
export function MenuRadio({ checked, onSelect, children }: { checked: boolean; onSelect: () => void; children: ReactNode }) {
  return (
    <button type="button" role="menuitemradio" tabIndex={-1} aria-checked={checked} className="menu-item menu-check menu-radio" onClick={onSelect}>
      <span className="menu-check-box menu-radio-dot" aria-hidden="true">
        {checked && <span className="menu-radio-fill" />}
      </span>
      {children}
    </button>
  );
}

export function MenuLink({ to, children, describedBy }: { to: string; children: ReactNode; describedBy?: string }) {
  const close = useContext(CloseCtx);
  return (
    <Link role="menuitem" tabIndex={-1} className="menu-item" to={to} onClick={close} aria-describedby={describedBy}>
      {children}
    </Link>
  );
}

/** A titled group of items (P89): screen readers announce its heading as the group's name. */
export function MenuGroup({ label, children }: { label: string; children: ReactNode }) {
  const id = useId();
  return (
    <div className="menu-group" role="group" aria-labelledby={id}>
      <p className="menu-heading" id={id} role="none">
        {label}
      </p>
      {children}
    </div>
  );
}

/** A non-interactive row inside a menu (a note). */
export function MenuRow({ children, id, className }: { children: ReactNode; id?: string; className?: string }) {
  return (
    <div className={`menu-row${className ? ` ${className}` : ""}`} role="none" id={id}>
      {children}
    </div>
  );
}
