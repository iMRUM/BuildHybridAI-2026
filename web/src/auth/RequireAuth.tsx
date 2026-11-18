import type { ReactNode } from "react";
import { Navigate } from "react-router";
import { useAuth } from "./AuthProvider";

/** Renders children for a signed-in user; waits while auth is still resolving. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <p className="container muted">Loading…</p>;
  if (!user) return <Navigate to="/signin" replace />;
  return <>{children}</>;
}
