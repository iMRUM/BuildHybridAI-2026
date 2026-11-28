// A small popover menu (P78): the account menu, the hub's Sound menu, a tile's ⋯, a household member's ⋯.
// A button opens a list of items; Escape, an outside click or choosing an item closes it, and Escape
// hands focus back to the button. It never navigates by itself, so the hub keeps monitoring.
import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router";

const CloseCtx = createContext<() => void>(() => undefined);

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
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent | MouseEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <span className={`menu${className ? ` ${className}` : ""}`} ref={root}>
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
        <CloseCtx.Provider value={() => setOpen(false)}>
          <div className={`menu-list menu-${align}`} role="menu" id={id} aria-label={label}>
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

export function MenuLink({ to, children }: { to: string; children: ReactNode }) {
  const close = useContext(CloseCtx);
  return (
    <Link role="menuitem" className="menu-item" to={to} onClick={close}>
      {children}
    </Link>
  );
}

/** A non-interactive row inside a menu (a checkbox, a note). */
export function MenuRow({ children }: { children: ReactNode }) {
  return <div className="menu-row">{children}</div>;
}
