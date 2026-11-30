import { useEffect } from "react";

/** Marks an alarm tile's "Seen it" button, the target of the A shortcut (P100). */
export const ALARM_SEEN_ATTR = "data-alarm-seen";
/** The alarm's time in ms on that button; newest is reached first. */
export const ALARM_AT_ATTR = "data-alarm-at";

const TYPING = "input, textarea, select, [contenteditable]:not([contenteditable='false'])";

function typingIn(el: Element | null): boolean {
  return !!el && el instanceof Element && el.closest(TYPING) !== null;
}

function seenButtons(): HTMLButtonElement[] {
  const at = (b: HTMLButtonElement) => {
    const n = Number(b.getAttribute(ALARM_AT_ATTR) || NaN);
    return Number.isNaN(n) ? -Infinity : n;
  };
  return Array.from(document.querySelectorAll<HTMLButtonElement>(`button[${ALARM_SEEN_ATTR}]:not(:disabled)`)).sort(
    (a, b) => at(b) - at(a),
  );
}

/**
 * P100: pressing A (no modifier, not while typing, no dialog open) focuses the newest open alarm's
 * "Seen it"; pressing it again moves to the next alarm, newest to oldest, wrapping. Focus never
 * moves on its own when an alarm arrives (owner 2026-11-30).
 */
export function useAlarmShortcut(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "a" && e.key !== "A") return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      if (typingIn(e.target as Element | null) || typingIn(document.activeElement)) return;
      if (document.querySelector("dialog[open], [aria-modal='true']")) return;
      const buttons = seenButtons();
      if (buttons.length === 0) return;
      const active = document.activeElement;
      const current = buttons.findIndex((b) => {
        const group = b.closest(".tile-answers") ?? b;
        return active !== null && group.contains(active);
      });
      e.preventDefault();
      buttons[(current + 1) % buttons.length].focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
}
