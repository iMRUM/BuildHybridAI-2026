import { useState } from "react";
import { Link, Outlet, useLocation } from "react-router";
import { signOut } from "firebase/auth";
import { auth } from "../../firebase/app";
import { useAuth } from "../../auth/AuthProvider";
import { retryHousehold, useHousehold, type HouseholdState } from "../../household/useHousehold";
import { HOUSEHOLD_ERROR_TEXT } from "../../household/errors";
import { Mark } from "./Mark";
import { useHubTheme } from "./useHubTheme";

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
  const who = user?.isAnonymous ? "Guest" : user?.displayName || user?.email || "Signed in";

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="header">
        <Link to="/" className="brand" translate="no">
          <Mark />
          Hearthguard
        </Link>
        <span className="header-status">
          <span
            className={`pill small ${household.status === "error" ? "error" : "muted"}`}
            title={household.status === "error" ? household.message : undefined}
          >
            {householdText(household)}
          </span>
          {household.status === "error" && <button onClick={retryHousehold}>Retry</button>}
        </span>
        <span className="spacer" />
        <nav className="header-account" aria-label="Account">
          <span className="header-who">{who}</span>
          {user && !user.isAnonymous && <Link to="/household">Household</Link>}
          {pathname !== "/" && <Link to="/">Switch mode</Link>}
          <button onClick={() => void handleSignOut()}>Sign out</button>
        </nav>
      </header>
      {signOutFailed && (
        <p role="alert" className="banner error header-banner">
          Couldn't sign out. Check your connection and try again.
        </p>
      )}
      <main id="main" tabIndex={-1} className="container">
        <Outlet />
      </main>
    </>
  );
}
