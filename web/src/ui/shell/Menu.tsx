// A small popover menu (P78): the account menu, the hub's Sound menu, a tile's ⋯, a household member's ⋯.
// A button opens a list of items and focus moves to the first; arrows move between items. Escape, a click
// or tap outside, tabbing away, or choosing an item closes it, and focus goes back to the button. It never
// navigates by itself, so the hub keeps monitoring.
import { createContext, useContext, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Link } from "react-router";

const CloseCtx = createContext<() => void>(() => undefined);
const ITEM = '[role="menuitem"]:not(:disabled), [role="menuitemcheckbox"]:not(:disabled)';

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
  const [open, setOpen] = useState(false);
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
    list.current?.querySelector<HTMLElement>(ITEM)?.focus();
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
    else if (e.key === "ArrowUp") next = (at - 1 + items.length) % items.length;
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
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen((o) => !o)}
      >
        {buttonLabel}
      </button>
      {open && (
        <CloseCtx.Provider value={() => close(true)}>
          <div className={`menu-list menu-${align}`} role="menu" id={id} aria-label={label} ref={list} onKeyDown={onListKey}>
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
    <button type="button" role="menuitemcheckbox" aria-checked={checked} className="menu-item menu-check" onClick={() => onChange(!checked)}>
      <span className="menu-check-box" aria-hidden="true">
        {checked ? "✓" : ""}
      </span>
      {children}
    </button>
  );
}

export function MenuLink({ to, children }: { to: string; children: ReactNode }) {
  const close = useContext(CloseCtx);
  return (
    <Link role="menuitem" className="menu-item" to={to} onClick={close}>
      {children}
    </Link>
  );
}

/** A non-interactive row inside a menu (a note). */
export function MenuRow({ children }: { children: ReactNode }) {
  return (
    <div className="menu-row" role="none">
      {children}
    </div>
  );
}
