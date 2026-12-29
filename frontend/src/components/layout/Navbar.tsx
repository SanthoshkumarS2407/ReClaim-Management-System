import { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { LogOut, Menu, X } from 'lucide-react';
import { getDashboardPathForRole } from '../../context/authContext';
import { useAuth } from '../../context/useAuth';
import { isDemoProfile } from '../../types/auth';
import { APP_NAME } from '../../lib/api';

const baseNavItems = [
  { to: '/', label: 'Overview', index: '01' },
  { to: '/status', label: 'System Status', index: '02' },
];

export function Navbar() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { profile, isAuthenticated, logout } = useAuth();
  const navigate = useNavigate();

  const dashboardPath = profile ? getDashboardPathForRole(profile.role) : '/login';

  const handleLogout = async () => {
    setMobileOpen(false);
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <header className="sticky top-0 z-30 border-b border-swiss-black bg-white">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-3 sm:h-16 sm:px-6 lg:px-8 xl:max-w-[1440px] 2xl:max-w-[1600px]">
        <NavLink
          to="/"
          onClick={() => setMobileOpen(false)}
          className="flex min-w-0 items-center gap-2.5 text-swiss-black sm:gap-3"
        >
          <img
            src="/images/reclaim-logo.jpg"
            alt="ReClaim logo"
            className="h-8 w-8 shrink-0 object-contain sm:h-9 sm:w-9"
          />
          <span className="truncate font-display text-xs font-bold uppercase tracking-[0.08em] sm:text-sm sm:tracking-[0.12em] lg:text-base">
            {APP_NAME}
          </span>
        </NavLink>

        <nav className="hidden items-center gap-5 lg:flex xl:gap-8" aria-label="Primary">
          {baseNavItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) =>
                `group flex items-center gap-2 border-b-2 py-1 font-display text-xs font-semibold uppercase tracking-[0.14em] transition-colors ${
                  isActive
                    ? 'border-swiss-red text-swiss-black'
                    : 'border-transparent text-swiss-muted hover:text-swiss-black'
                }`
              }
            >
              <span className="font-mono text-[11px] text-swiss-red">{item.index}</span>
              <span>{item.label}</span>
            </NavLink>
          ))}

          {isAuthenticated && profile && (
            <NavLink
              to={dashboardPath}
              className={({ isActive }) =>
                `group flex items-center gap-2 border-b-2 py-1 font-display text-xs font-semibold uppercase tracking-[0.14em] transition-colors ${
                  isActive
                    ? 'border-swiss-red text-swiss-black'
                    : 'border-transparent text-swiss-muted hover:text-swiss-black'
                }`
              }
            >
              <span className="font-mono text-[11px] text-swiss-red">03</span>
              <span>Dashboard</span>
            </NavLink>
          )}
        </nav>

        <div className="hidden min-w-0 items-center gap-2.5 lg:flex xl:gap-3">
          {isAuthenticated && profile ? (
            <>
              {isDemoProfile(profile) && (
                <span className="shrink-0 border border-swiss-red bg-swiss-red px-2 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white">
                  Demo
                </span>
              )}
              <span
                title={`${profile.role} · ${profile.full_name}`}
                className="max-w-[160px] truncate border border-swiss-black px-2.5 py-1 font-mono text-[11px] font-semibold uppercase tracking-wider text-swiss-black xl:max-w-[240px]"
              >
                {profile.role} · {profile.full_name}
              </span>
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="inline-flex shrink-0 items-center gap-1.5 border border-swiss-black bg-white px-3 py-1 font-display text-xs font-semibold uppercase tracking-[0.12em] text-swiss-black transition-colors hover:bg-swiss-black hover:text-white"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Sign Out</span>
              </button>
            </>
          ) : (
            <>
              <NavLink
                to="/login"
                className="shrink-0 border border-swiss-black px-3.5 py-1.5 font-display text-xs font-semibold uppercase tracking-[0.14em] text-swiss-black transition-colors hover:bg-swiss-surface"
              >
                Sign In
              </NavLink>
              <NavLink
                to="/signup"
                className="shrink-0 bg-swiss-red px-3.5 py-1.5 font-display text-xs font-semibold uppercase tracking-[0.14em] text-white transition-colors hover:bg-swiss-red-dark"
              >
                Sign Up
              </NavLink>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center border border-swiss-black text-swiss-black hover:bg-swiss-surface lg:hidden"
          aria-expanded={mobileOpen}
          aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {mobileOpen && (
        <nav
          className="border-t border-swiss-line bg-white px-3 py-4 sm:px-6 lg:hidden"
          aria-label="Mobile navigation"
        >
          <div className="flex flex-col gap-2">
            {baseNavItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  `flex items-center justify-between border px-3 py-2.5 font-display text-xs font-semibold uppercase tracking-[0.14em] ${
                    isActive
                      ? 'border-swiss-black bg-swiss-surface text-swiss-black'
                      : 'border-swiss-line text-swiss-muted hover:border-swiss-black hover:text-swiss-black'
                  }`
                }
              >
                <span>{item.label}</span>
                <span className="font-mono text-[11px] text-swiss-red">{item.index}</span>
              </NavLink>
            ))}

            {isAuthenticated && profile ? (
              <>
                <NavLink
                  to={dashboardPath}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center justify-between border px-3 py-2.5 font-display text-xs font-semibold uppercase tracking-[0.14em] ${
                      isActive
                        ? 'border-swiss-black bg-swiss-surface text-swiss-black'
                        : 'border-swiss-line text-swiss-muted hover:border-swiss-black hover:text-swiss-black'
                    }`
                  }
                >
                  <span className="truncate pr-2">
                    Dashboard ({profile.role}
                    {isDemoProfile(profile) ? ' · DEMO' : ''})
                  </span>
                  <span className="shrink-0 font-mono text-[11px] text-swiss-red">03</span>
                </NavLink>
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="flex min-h-[44px] items-center justify-between border border-swiss-black px-3 py-2.5 font-display text-xs font-semibold uppercase tracking-[0.14em] text-swiss-black"
                >
                  <span>Sign Out · {profile.full_name}</span>
                  <LogOut className="h-4 w-4 shrink-0 text-swiss-red" />
                </button>
              </>
            ) : (
              <div className="grid grid-cols-2 gap-2 pt-1">
                <NavLink
                  to="/login"
                  onClick={() => setMobileOpen(false)}
                  className="border border-swiss-black px-3 py-2.5 text-center font-display text-xs font-semibold uppercase tracking-[0.14em] text-swiss-black"
                >
                  Sign In
                </NavLink>
                <NavLink
                  to="/signup"
                  onClick={() => setMobileOpen(false)}
                  className="bg-swiss-red px-3 py-2.5 text-center font-display text-xs font-semibold uppercase tracking-[0.14em] text-white"
                >
                  Sign Up
                </NavLink>
              </div>
            )}
          </div>
        </nav>
      )}
    </header>
  );
}
