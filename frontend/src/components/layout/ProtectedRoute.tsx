import { Link, Navigate, Outlet, useLocation } from "react-router-dom";

import { useAuth } from "../../context/AuthContext";
import { Button } from "../common/Button";
import { Spinner } from "../common/Spinner";

function FullPageLoader() {
  return (
    <div className="flex min-h-[50vh] items-center justify-center">
      <Spinner size="lg" label="Checking authentication..." />
    </div>
  );
}

export function ProtectedRoute() {
  const { isAuthenticated, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return <FullPageLoader />;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return <Outlet />;
}

export function AdminRoute() {
  const { user, isAuthenticated, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return <FullPageLoader />;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (user?.role !== "admin") {
    return (
      <div className="mx-auto flex max-w-lg flex-col items-center px-4 py-24 text-center">
        <p className="text-xs font-semibold uppercase tracking-widest text-danger">
          403 Forbidden
        </p>
        <h1 className="mt-2 font-serif text-3xl font-semibold text-ink">
          No access
        </h1>
        <p className="mt-3 text-sm text-ink-muted">
          You do not have administrator permissions to view this area.
        </p>
        <div className="mt-6 flex gap-3">
          <Link to="/dashboard">
            <Button variant="primary">Go to Studio</Button>
          </Link>
          <Link to="/library">
            <Button variant="secondary">Browse Library</Button>
          </Link>
        </div>
      </div>
    );
  }

  return <Outlet />;
}
