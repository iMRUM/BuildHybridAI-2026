// The hub is always dark (owner, 2026-11-21; brief §2), and so are sign-in, the mode picker and join
// (owner, 2026-11-28, P78): on those routes <html> carries data-theme="dark" so body, overscroll,
// scrollbars and portals are dark too. Other screens follow the system. index.html mirrors this list.
import { useLayoutEffect } from "react";
import { useLocation } from "react-router";

export const HUB_THEME_COLOR = "#1b1510";

/** Routes that are dark whatever the system theme. */
export function isAlwaysDark(pathname: string): boolean {
  return (
    pathname === "/" ||
    pathname === "/signin" ||
    pathname === "/hub" ||
    pathname === "/demo/cameras" ||
    pathname.startsWith("/hub/") ||
    pathname.startsWith("/join/")
  );
}

/** Applies the hub's dark theme for `pathname`; returns a function that undoes it. */
export function applyTheme(pathname: string, doc: Document = document): () => void {
  if (!isAlwaysDark(pathname)) return () => undefined;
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
