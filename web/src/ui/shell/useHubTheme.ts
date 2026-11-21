// The hub is always dark (owner, 2026-11-21; brief §2): while the route is /hub, <html> carries
// data-theme="dark" so body, overscroll, scrollbars and portals are dark too. Other screens follow the system.
import { useLayoutEffect } from "react";
import { useLocation } from "react-router";

export const HUB_THEME_COLOR = "#1b1510";

const isHub = (pathname: string) => pathname === "/hub" || pathname.startsWith("/hub/");

/** Applies the hub's dark theme for `pathname`; returns a function that undoes it. */
export function applyTheme(pathname: string, doc: Document = document): () => void {
  if (!isHub(pathname)) return () => undefined;
  const html = doc.documentElement;
  // index.html has one theme-color per system scheme; the hub darkens them all.
  const metas = [...doc.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')];
  const prev = metas.map((m) => m.getAttribute("content"));
  html.dataset.theme = "dark";
  html.style.colorScheme = "dark";
  for (const m of metas) m.setAttribute("content", HUB_THEME_COLOR);
  return () => {
    delete html.dataset.theme;
    html.style.colorScheme = "";
    metas.forEach((m, i) => {
      const c = prev[i];
      if (c !== null) m.setAttribute("content", c);
    });
  };
}

export function useHubTheme(): void {
  const { pathname } = useLocation();
  useLayoutEffect(() => applyTheme(pathname), [pathname]);
}
