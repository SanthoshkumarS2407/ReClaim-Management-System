import { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { getDashboardPathForRole } from '../../context/authContext';
import { useAuth } from '../../context/useAuth';
import { UserRole } from '../../types/auth';

interface ProtectedRouteProps {
  children: ReactNode;
  allowedRoles?: UserRole[];
}

function SessionLoadingScreen() {
  return (
    <div className="border border-swiss-black bg-white p-8">
      <div className="flex items-center gap-3">
        <span className="h-2.5 w-2.5 animate-pulse bg-swiss-red" aria-hidden="true" />
        <p className="font-mono text-xs uppercase tracking-[0.16em] text-swiss-black">
          Verifying authenticated session...
        </p>
      </div>
    </div>
  );
}

export function ProtectedRoute({ children, allowedRoles }: ProtectedRouteProps) {
  const { profile, isAuthenticated, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return <SessionLoadingScreen />;
  }

  if (!isAuthenticated || !profile) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  if (allowedRoles && !allowedRoles.includes(profile.role)) {
    return (
      <Navigate
        to={getDashboardPathForRole(profile.role)}
        replace
        state={{
          accessDenied: true,
          attemptedPath: location.pathname,
        }}
      />
    );
  }

  return <>{children}</>;
}

export function PublicOnlyRoute({ children }: { children: ReactNode }) {
  const { profile, isAuthenticated, isLoading } = useAuth();

  if (isLoading) {
    return <SessionLoadingScreen />;
  }

  if (isAuthenticated && profile) {
    return <Navigate to={getDashboardPathForRole(profile.role)} replace />;
  }

  return <>{children}</>;
}

export function RoleDashboardRedirect() {
  const { profile, isAuthenticated, isLoading } = useAuth();

  if (isLoading) {
    return <SessionLoadingScreen />;
  }

  if (!isAuthenticated || !profile) {
    return <Navigate to="/login" replace />;
  }

  return <Navigate to={getDashboardPathForRole(profile.role)} replace />;
}
