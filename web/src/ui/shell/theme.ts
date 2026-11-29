// The device's theme (P90): System, Light or Dark, chosen from the header menu and saved per device.
// System leaves <html> without data-theme, so styles.css follows the OS (prefers-color-scheme); Light or
// Dark sets it. index.html applies the saved choice before the first paint and mirrors THEME_KEY.
// The live camera (NodeScreen) forces dark while it runs and re-applies the saved choice after Stop.
import { useCallback, useEffect, useState } from "react";

export type ThemeChoice = "system" | "light" | "dark";

export const THEME_KEY = "hearthguard.theme";
/** Each theme's --bg, for the browser's theme-color. */
export const THEME_COLORS = { light: "#f6ecd9", dark: "#1b1510" } as const;

function parse(v: string | null): ThemeChoice {
  return v === "light" || v === "dark" ? v : "system";
}

export function readThemeChoice(): ThemeChoice {
  try {
    return parse(localStorage.getItem(THEME_KEY));
  } catch {
    return "system";
  }
}

export function saveThemeChoice(c: ThemeChoice): void {
  try {
    if (c === "system") localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, c);
  } catch {
    // Blocked storage: the choice lasts until reload.
  }
}

export function applyThemeChoice(c: ThemeChoice, doc: Document = document): void {
  const html = doc.documentElement;
  if (html.dataset.fullscreen === "node") return; // the live camera owns the theme until Stop
  for (const m of doc.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    const scheme = c !== "system" ? c : (m.getAttribute("media") ?? "").includes("dark") ? "dark" : "light";
    m.setAttribute("content", THEME_COLORS[scheme]);
  }
  if (c === "system") {
    delete html.dataset.theme;
    html.style.colorScheme = "";
  } else {
    html.dataset.theme = c;
    html.style.colorScheme = c;
  }
}

/** On load (main.tsx): the head script set data-theme before the first paint; this colours the browser bar. */
export function startTheme(doc: Document = document): void {
  applyThemeChoice(readThemeChoice(), doc);
}

/** The live camera (NodeScreen): dark whatever the choice, native controls and browser bar included. */
export function forceLiveDark(doc: Document = document): void {
  const html = doc.documentElement;
  html.dataset.fullscreen = "node";
  html.dataset.theme = "dark";
  html.style.colorScheme = "dark";
  for (const m of doc.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) m.setAttribute("content", THEME_COLORS.dark);
}

export function useThemeChoice():[ThemeChoice, (c: ThemeChoice) => void] {
  const [choice, setChoiceState] = useState<ThemeChoice>(readThemeChoice);
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== THEME_KEY && e.key !== null) return;
      const c = readThemeChoice();
      setChoiceState(c);
      applyThemeChoice(c);
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
  const setChoice = useCallback((c: ThemeChoice) => {
    saveThemeChoice(c);
    applyThemeChoice(c);
    setChoiceState(c);
  }, []);
  return [choice, setChoice];
}
