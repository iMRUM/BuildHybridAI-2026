import { useEffect } from "react";

/** Marks an alarm tile's "Seen it" button, the target of the A shortcut (P100). */
export const ALARM_SEEN_ATTR = "data-alarm-seen";
/** The alarm's time in ms on that button; newest is reached first. */
export const ALARM_AT_ATTR = "data-alarm-at";

/**
 * Where A is a letter being typed. Only text-like inputs count (P107): a checkbox, radio, switch,
 * range or button input never takes text, so A still works there. An unknown type stays blocking.
 */
const NOT_TEXT = ["checkbox", "radio", "range", "button", "submit", "reset", "color", "file", "image"]
  .map((t) => `[type='${t}' i]`)
  .join(", ");
const TYPING = `input:not(${NOT_TEXT}), textarea, select, [contenteditable]:not([contenteditable='false'])`;

function typingIn(el: Element | null): boolean {
  return !!el && el instanceof Element && el.closest(TYPING) !== null;
}

function inDialog(el: Element | null): boolean {
  return !!el && el instanceof Element && el.closest("[role='dialog'], dialog") !== null;
}

/**
 * The letter A, or the A key on a non-Latin layout (Hebrew gives "ש"). A Latin layout that puts
 * another letter on that key (AZERTY's Q) keeps its letter.
 */
function isA(e: KeyboardEvent): boolean {
  if (e.key === "a" || e.key === "A") return true;
  return e.code === "KeyA" && !/^[a-z]$/i.test(e.key);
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
      if (!isA(e)) return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      if (typingIn(e.target as Element | null) || typingIn(document.activeElement)) return;
      // A dialog open over the hub (modal, or the non-modal Rules drawer), or focus in an inline one.
      if (document.querySelector("dialog[open], [aria-modal='true'], .drawer[role='dialog']")) return;
      if (inDialog(e.target as Element | null) || inDialog(document.activeElement)) return;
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
