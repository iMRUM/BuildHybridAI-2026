import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router";
import { useAuth } from "./AuthProvider";
import { signInPath } from "./returnTo";

/** Renders children for a signed-in user; waits while auth is still resolving. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const { pathname, search } = useLocation();
  if (loading) return <p className="container muted">Loading…</p>;
  if (!user) return <Navigate to={signInPath(pathname + search)} replace />;
  return <>{children}</>;
}
