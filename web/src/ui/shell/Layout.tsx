import { useEffect, useState } from "react";
import { Link, Outlet, useLocation } from "react-router";
import { signOut } from "firebase/auth";
import { auth } from "../../firebase/app";
import { useAuth } from "../../auth/AuthProvider";
import { retryHousehold, useHousehold, type HouseholdState } from "../../household/useHousehold";
import { HOUSEHOLD_ERROR_TEXT } from "../../household/errors";
import { Mark } from "./Mark";
import { useHubTheme } from "./useHubTheme";
import { Menu, MenuItem, MenuLink, MenuRow } from "./Menu";
import { HeaderSlot, HeaderSlotProvider, useHeaderSettings } from "./HeaderSlot";
import { MenuIcon } from "./icons";
import { homePath, modeForPath, setLastMode } from "../../modes";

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
  // A role screen opened any way (picker, bookmark, push-alert link) makes this device that role (P89).
  useEffect(() => {
    const mode = modeForPath(pathname);
    if (mode) setLastMode(mode);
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
  return (
    <Menu label="Menu" className="header-menu" align="start" buttonLabel={<MenuIcon />}>
      <p className="menu-heading" role="none">Personal</p>
      <MenuRow>
        <span className="header-who">{who}</span>
      </MenuRow>
      {user && !user.isAnonymous && <MenuLink to="/household">Household</MenuLink>}
      {pathname !== "/" && <MenuLink to="/">Switch mode</MenuLink>}
      <MenuItem onSelect={onSignOut}>Sign out</MenuItem>
      {settings && (
        <>
          <p className="menu-heading" role="none">Settings</p>
          {settings}
        </>
      )}
    </Menu>
  );
}
