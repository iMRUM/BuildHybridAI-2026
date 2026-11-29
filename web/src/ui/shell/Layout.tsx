import { useEffect, useId, useState } from "react";
import { Link, Outlet, useLocation } from "react-router";
import { signOut } from "firebase/auth";
import { auth } from "../../firebase/app";
import { useAuth } from "../../auth/AuthProvider";
import { retryHousehold, useHousehold, type HouseholdState } from "../../household/useHousehold";
import { HOUSEHOLD_ERROR_TEXT } from "../../household/errors";
import { Mark } from "./Mark";
import { useHubTheme } from "./useHubTheme";
import { Menu, MenuGroup, MenuItem, MenuLink, MenuRadio, MenuRow } from "./Menu";
import { useThemeChoice, type ThemeChoice } from "./theme";
import { HeaderSlot, HeaderSlotProvider, useHeaderSettings } from "./HeaderSlot";
import { MenuIcon } from "./icons";
import { MODES, getLastMode, homePath, modeForPath, roleScreenMode, setLastMode } from "../../modes";

function householdText(h: HouseholdState): string {
  if (h.status === "ready") return "Household ready";
  if (h.status === "error") return HOUSEHOLD_ERROR_TEXT[h.kind];
  return "Setting up household…";
}

export function Layout({ onSignOut = () => signOut(auth) }: { onSignOut?: () => Promise<unknown> }) {
  useHubTheme();
  const { user } = useAuth();
  const household = useHousehold(user);
  const [signOutFailed, setSignOutFailed] = useState(false);
  const handleSignOut = async () => {
    setSignOutFailed(false);
    try {
      await onSignOut();
    } catch {
      setSignOutFailed(true); // still signed in: auth state is unchanged
    }
  };
  const { pathname } = useLocation();
  // A device with no role yet takes the role of the first role screen it opens (bookmark, shared link), so
  // its logo has a home. Once it has one, only the picker (or the camera screen, the demo) changes it: a
  // hub laptop that follows a push to the alerts list stays the hub (P89, final review I1).
  useEffect(() => {
    const mode = roleScreenMode(pathname);
    if (mode && !getLastMode()) setLastMode(mode);
  }, [pathname]);
  const who = user?.isAnonymous ? "Guest" : user?.displayName || user?.email || "Signed in";

  return (
    <HeaderSlotProvider>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="header">
        <HeaderMenu who={who} user={user} pathname={pathname} onSignOut={() => void handleSignOut()} />
        <Link to={homePath(pathname)} className="brand" translate="no">
          <Mark />
          Hearthguard
        </Link>
        {household.status === "error" && (
          <span className="header-status">
            <span className="pill small error" title={household.message}>
              {householdText(household)}
            </span>
            <button onClick={retryHousehold}>Retry</button>
          </span>
        )}
        <HeaderSlot />
        <span className="spacer" />
      </header>
      {signOutFailed && (
        <p role="alert" className="banner error header-banner">
          Couldn't sign out. Check your connection and try again.
        </p>
      )}
      <main id="main" tabIndex={-1} className="container">
        <Outlet />
      </main>
    </HeaderSlotProvider>
  );
}

/** The header's one hamburger: who is signed in and where to go (Personal), then the screen's own switches (Settings). */
const THEMES: [ThemeChoice, string][] = [
  ["system", "System"],
  ["light", "Light"],
  ["dark", "Dark"],
];

function HeaderMenu({
  who,
  user,
  pathname,
  onSignOut,
}: {
  who: string;
  user: { isAnonymous: boolean } | null;
  pathname: string;
  onSignOut: () => void;
}) {
  const settings = useHeaderSettings();
  const [theme, setTheme] = useThemeChoice();
  const hintId = useId();
  // What the device is: its saved role, or on a fresh device the screen it is on.
  const role = MODES.find((m) => m.mode === (getLastMode() ?? modeForPath(pathname)));
  const onHub = modeForPath(pathname) === "hub";
  return (
    <Menu label="Menu" className="header-menu" align="start" buttonLabel={<MenuIcon />}>
      <MenuGroup label="Account">
        <MenuRow>
          <span className="muted">Signed in as </span>
          <span className="header-who">{who}</span>
        </MenuRow>
        {user && !user.isAnonymous && <MenuLink to="/household">Household</MenuLink>}
        <MenuItem onSelect={onSignOut}>Sign out</MenuItem>
      </MenuGroup>
      {/* What this device is (P89): the logo's destination, named; changing it is its own choice. */}
      <MenuGroup label="This device">
        <MenuRow className="device-role">
          {role ? (
            <>
              <strong>{role.label}</strong>
              <span className="muted small">{role.blurb}</span>
            </>
          ) : (
            <span className="muted">Not chosen yet</span>
          )}
        </MenuRow>
        {pathname !== "/" && (
          <MenuLink to="/" describedBy={onHub ? hintId : undefined}>
            Change what this device is
          </MenuLink>
        )}
        {pathname !== "/" && onHub && (
          <MenuRow id={hintId} className="muted small device-hint">
            Stops watching on this laptop
          </MenuRow>
        )}
      </MenuGroup>
      {/* The theme is per device (P90): System follows the OS until Light or Dark is chosen. */}
      <MenuGroup label="Theme">
        {THEMES.map(([value, label]) => (
          <MenuRadio key={value} checked={theme === value} onSelect={() => setTheme(value)}>
            {label}
          </MenuRadio>
        ))}
      </MenuGroup>
      {settings && <MenuGroup label="Settings">{settings}</MenuGroup>}
    </Menu>
  );
}
