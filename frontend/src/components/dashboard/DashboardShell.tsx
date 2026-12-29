import { FormEvent, ReactNode, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  Loader2,
  LogOut,
  Menu,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/useAuth';
import { useNotifications } from '../../context/useNotifications';
import { apiClient, extractApiErrorMessage } from '../../lib/api';
import { NotificationBar } from '../notifications/NotificationBar';
import {
  validateFullNameField,
  validateOptionalPhoneField,
} from '../../lib/validation';
import {
  ApiSuccessResponse,
  DashboardPayload,
  isDemoProfile,
  UserProfile,
  UserRole,
} from '../../types/auth';
import { AlertBanner } from '../ui/AlertBanner';

export interface SidebarNavItem {
  id: string;
  label: string;
  to: string;
  badgeCount?: number;
}

interface DashboardShellProps {
  index: string;
  roleTitle: string;
  endpoint: '/dashboard/user' | '/dashboard/staff' | '/dashboard/admin';
  subtitle: string;
  sidebarItems?: SidebarNavItem[];
  activeSection?: string;
  onDataLoaded?: (payload: DashboardPayload) => void;
  children?: ReactNode;
}

interface RedirectState {
  accessDenied?: boolean;
  attemptedPath?: string;
}

const ROLE_BADGE_CLASS: Record<UserRole, string> = {
  USER: 'border-swiss-black bg-white text-swiss-black',
  STAFF: 'border-swiss-black bg-swiss-surface text-swiss-black',
  ADMIN: 'border-swiss-red bg-swiss-red text-white',
};

function ProfileEditorForm({
  profile,
  onProfileUpdated,
}: {
  profile: UserProfile;
  onProfileUpdated: (profile: UserProfile) => void;
}) {
  const [fullName, setFullName] = useState(profile.full_name);
  const [phone, setPhone] = useState(profile.phone ?? '');
  const [department, setDepartment] = useState(profile.department ?? '');
  const [profileErrors, setProfileErrors] = useState<Record<string, string | null>>({});
  const [profileMessage, setProfileMessage] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);

  const handleSaveProfile = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setProfileMessage(null);
    setProfileError(null);

    const nameErr = validateFullNameField(fullName);
    const phoneErr = validateOptionalPhoneField(phone);
    if (nameErr || phoneErr) {
      setProfileErrors({ fullName: nameErr, phone: phoneErr });
      return;
    }

    setProfileErrors({});
    setSavingProfile(true);

    try {
      const response = await apiClient.patch<
        ApiSuccessResponse<{ profile: UserProfile }>
      >('/auth/profile', {
        fullName: fullName.trim(),
        phone: phone.trim() || null,
        department: department.trim() || null,
      });
      const savedProfile = response.data.data.profile;
      setFullName(savedProfile.full_name);
      setPhone(savedProfile.phone ?? '');
      setDepartment(savedProfile.department ?? '');
      onProfileUpdated(savedProfile);
      setProfileMessage('Profile synchronized with Supabase.');
    } catch (err) {
      setProfileError(extractApiErrorMessage(err, 'Failed to update profile.'));
    } finally {
      setSavingProfile(false);
    }
  };

  return (
    <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-4" noValidate>
      {profileError && <AlertBanner variant="error" message={profileError} />}
      {profileMessage && <AlertBanner variant="success" message={profileMessage} />}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label
            htmlFor="profile-fullname"
            className="block font-display text-xs font-semibold uppercase tracking-[0.14em] text-swiss-black"
          >
            Full Name
          </label>
          <input
            id="profile-fullname"
            type="text"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="w-full border border-swiss-black bg-white px-3.5 py-2 text-sm text-swiss-black focus:border-swiss-red focus:outline-none"
          />
          {profileErrors.fullName && (
            <p className="font-mono text-[11px] text-swiss-red">
              {profileErrors.fullName}
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="profile-phone"
            className="block font-display text-xs font-semibold uppercase tracking-[0.14em] text-swiss-black"
          >
            Phone
          </label>
          <input
            id="profile-phone"
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="Optional"
            className="w-full border border-swiss-black bg-white px-3.5 py-2 text-sm text-swiss-black focus:border-swiss-red focus:outline-none"
          />
          {profileErrors.phone && (
            <p className="font-mono text-[11px] text-swiss-red">
              {profileErrors.phone}
            </p>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label
            htmlFor="profile-department"
            className="block font-display text-xs font-semibold uppercase tracking-[0.14em] text-swiss-black"
          >
            Department / Unit
          </label>
          <input
            id="profile-department"
            type="text"
            value={department}
            onChange={(e) => setDepartment(e.target.value)}
            placeholder="Optional"
            className="w-full border border-swiss-black bg-white px-3.5 py-2 text-sm text-swiss-black focus:border-swiss-red focus:outline-none"
          />
        </div>

        <div className="space-y-1.5">
          <span className="block font-display text-xs font-semibold uppercase tracking-[0.14em] text-swiss-black">
            Assigned Role
          </span>
          <div className="border border-swiss-line bg-swiss-surface px-3.5 py-2 font-mono text-sm text-swiss-muted">
            {profile.role} (managed by ADMIN)
          </div>
        </div>
      </div>

      <button
        type="submit"
        disabled={savingProfile}
        className="inline-flex items-center gap-2 bg-swiss-black px-5 py-2.5 font-display text-xs font-semibold uppercase tracking-[0.14em] text-white transition-colors hover:bg-swiss-red disabled:opacity-60"
      >
        {savingProfile && <Loader2 className="h-4 w-4 animate-spin" />}
        <span>{savingProfile ? 'Saving...' : 'Save Profile'}</span>
      </button>
    </form>
  );
}

export function DashboardShell({
  index,
  roleTitle,
  endpoint,
  subtitle,
  sidebarItems,
  activeSection = 'overview',
  onDataLoaded,
  children,
}: DashboardShellProps) {
  const { profile, setProfile, logout } = useAuth();
  const { lastOpsSignalAt, unreadCount, socketConnected } = useNotifications();
  const location = useLocation();
  const navigate = useNavigate();
  const redirectState = (location.state as RedirectState | null) ?? null;

  const [dashboard, setDashboard] = useState<DashboardPayload | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadingDashboard, setLoadingDashboard] = useState(true);
  const [drawerOpenPath, setDrawerOpenPath] = useState<string | null>(null);
  const mobileMenuOpen = drawerOpenPath === location.pathname;

  const handleLogout = async () => {
    setDrawerOpenPath(null);
    await logout();
    navigate('/login', { replace: true });
  };

  useEffect(() => {
    if (!mobileMenuOpen) {
      return;
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setDrawerOpenPath(null);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [mobileMenuOpen]);

  useEffect(() => {
    let active = true;
    const loadDashboard = async () => {
      try {
        const res = await apiClient.get<ApiSuccessResponse<DashboardPayload>>(endpoint);
        if (active) {
          setDashboard(res.data.data);
          setLoadError(null);
          onDataLoaded?.(res.data.data);
        }
      } catch (err) {
        if (active) {
          setLoadError(extractApiErrorMessage(err, 'Failed to verify dashboard permissions.'));
        }
      } finally {
        if (active) {
          setLoadingDashboard(false);
        }
      }
    };

    void loadDashboard();
    return () => {
      active = false;
    };
  }, [endpoint, onDataLoaded, lastOpsSignalAt]);

  if (!profile) {
    return null;
  }

  const activeItemLabel =
    sidebarItems?.find((item) => item.id === activeSection)?.label ?? roleTitle;

  const permissionsAndProfileContent = (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <section className="min-w-0 space-y-5 border border-swiss-black bg-white p-4 sm:p-6 lg:col-span-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-swiss-line pb-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 shrink-0 text-swiss-red" />
            <h2 className="font-display text-xs font-bold uppercase tracking-[0.14em]">
              Verified Permissions
            </h2>
          </div>
          <span className="font-mono text-[11px] text-swiss-muted">
            {loadingDashboard ? 'VERIFYING...' : 'API VERIFIED'}
          </span>
        </div>

        {dashboard ? (
          <ul className="space-y-2.5">
            {dashboard.capabilities.map((cap) => (
              <li
                key={cap}
                className="flex items-start gap-2.5 text-sm leading-relaxed text-swiss-ink"
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-swiss-red" />
                <span className="min-w-0 break-words">{cap}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="font-mono text-xs text-swiss-muted">
            Loading verified role permissions from backend...
          </p>
        )}

        <dl className="divide-y divide-swiss-line border-t border-swiss-line pt-3 text-xs">
          <div className="flex flex-col gap-1 py-2 sm:flex-row sm:justify-between sm:gap-4">
            <dt className="shrink-0 font-mono uppercase text-swiss-muted">Profile ID</dt>
            <dd className="min-w-0 break-all font-mono text-swiss-black sm:text-right">{profile.id}</dd>
          </div>
          <div className="flex flex-col gap-1 py-2 sm:flex-row sm:justify-between sm:gap-4">
            <dt className="shrink-0 font-mono uppercase text-swiss-muted">Email</dt>
            <dd className="min-w-0 break-all font-mono text-swiss-black sm:text-right">{profile.email}</dd>
          </div>
          <div className="flex flex-col gap-1 py-2 sm:flex-row sm:justify-between sm:gap-4">
            <dt className="shrink-0 font-mono uppercase text-swiss-muted">Updated</dt>
            <dd className="min-w-0 font-mono text-swiss-black sm:text-right">
              {new Date(profile.updated_at).toLocaleString()}
            </dd>
          </div>
        </dl>
      </section>

      <section className="min-w-0 space-y-5 border border-swiss-black bg-white p-4 sm:p-6 lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-swiss-line pb-3">
          <div className="flex items-center gap-2">
            <UserCheck className="h-4 w-4 shrink-0 text-swiss-red" />
            <h2 className="font-display text-xs font-bold uppercase tracking-[0.14em]">
              Profile Details
            </h2>
          </div>
          <span className="font-mono text-[11px] text-swiss-muted">
            public.profiles
          </span>
        </div>

        <ProfileEditorForm
          key={profile.id}
          profile={profile}
          onProfileUpdated={setProfile}
        />
      </section>
    </div>
  );

  const renderSidebarLinks = (mobile = false) =>
    sidebarItems && (
      <nav aria-label={`${profile.role} Dashboard Navigation`} className="divide-y divide-swiss-line">
        {sidebarItems.map((item, idx) => {
          const isActive = item.id === activeSection;
          const num = String(idx + 1).padStart(2, '0');
          return (
            <Link
              key={item.id}
              to={item.to}
              onClick={() => {
                if (mobile) setDrawerOpenPath(null);
              }}
              className={`flex min-h-[44px] items-center justify-between gap-2 px-4 py-2.5 text-xs transition-colors ${
                isActive
                  ? 'border-l-4 border-swiss-red bg-swiss-black font-semibold text-white'
                  : 'border-l-4 border-transparent bg-white text-swiss-black hover:bg-swiss-surface'
              }`}
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <span
                  className={`shrink-0 font-mono text-[10px] font-bold ${
                    isActive ? 'text-swiss-red' : 'text-swiss-muted'
                  }`}
                >
                  {num}
                </span>
                <span className="truncate font-display uppercase tracking-[0.09em]">
                  {item.label}
                </span>
              </span>
              {typeof item.badgeCount === 'number' && item.badgeCount > 0 && (
                <span
                  className={`shrink-0 px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                    isActive
                      ? 'bg-swiss-red text-white'
                      : 'border border-swiss-red text-swiss-red'
                  }`}
                >
                  {item.badgeCount}
                </span>
              )}
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => void handleLogout()}
          className="flex min-h-[44px] w-full items-center justify-between border-l-4 border-transparent bg-white px-4 py-3 text-left font-display text-xs font-semibold uppercase tracking-[0.1em] text-swiss-red transition-colors hover:bg-swiss-surface"
        >
          <span>Logout</span>
          <LogOut className="h-3.5 w-3.5 shrink-0" />
        </button>
      </nav>
    );

  return (
    <div className="min-w-0 space-y-6 sm:space-y-8">
      {redirectState?.accessDenied && (
        <AlertBanner
          variant="error"
          message={`Access restricted: your ${profile.role} role does not permit access to ${redirectState.attemptedPath ?? 'that route'}. Redirected to your authorized workspace.`}
        />
      )}

      <section className="flex flex-col gap-4 border-b border-swiss-black pb-5 sm:gap-5 sm:pb-6 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0 space-y-2.5">
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <span className="font-mono text-xs font-bold tracking-[0.16em] text-swiss-red">
              {index}
            </span>
            <span
              className={`border px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.14em] sm:px-2.5 sm:text-[11px] sm:tracking-[0.16em] ${ROLE_BADGE_CLASS[profile.role]}`}
            >
              Role: {profile.role}
            </span>
            <span className="border border-swiss-line px-2 py-0.5 font-mono text-[10px] uppercase text-swiss-muted sm:px-2.5 sm:text-[11px]">
              {profile.is_active ? 'Account Active' : 'Inactive'}
            </span>
            <span className="border border-swiss-line px-2 py-0.5 font-mono text-[10px] uppercase text-swiss-muted sm:px-2.5 sm:text-[11px]">
              {socketConnected ? 'Real-Time: Live' : 'Sync: Polling'}
            </span>
            {isDemoProfile(profile) && (
              <span className="border border-swiss-red bg-swiss-red px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-white sm:px-2.5 sm:text-[11px] sm:tracking-[0.14em]">
                Demo Account · Sandbox
              </span>
            )}
          </div>

          <h1 className="font-display text-2xl font-bold tracking-tight text-swiss-black sm:text-3xl lg:text-4xl">
            {roleTitle}
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-swiss-muted sm:text-base">
            {subtitle}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleLogout()}
          className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-2 border border-swiss-black bg-white px-4 py-2.5 font-display text-xs font-semibold uppercase tracking-[0.14em] text-swiss-black transition-colors hover:bg-swiss-black hover:text-white sm:w-auto"
        >
          <LogOut className="h-4 w-4" />
          <span>Sign Out</span>
        </button>
      </section>

      {isDemoProfile(profile) && (
        <div
          role="status"
          className="flex flex-col gap-2 border border-swiss-red bg-white px-4 py-3 text-xs text-swiss-ink sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-5"
        >
          <div className="min-w-0 space-y-1 sm:space-y-0">
            <span className="font-mono font-bold uppercase tracking-[0.12em] text-swiss-red">
              Demo Sandbox Mode Active
            </span>
            <span className="mx-2 hidden text-swiss-line sm:inline">|</span>
            <span className="block sm:inline">
              Viewing isolated demo records only. Real user accounts, live operational records, and destructive admin actions are blocked.
            </span>
          </div>
          <span className="break-all font-mono text-[11px] uppercase text-swiss-muted">
            {profile.email}
          </span>
        </div>
      )}

      {loadError && <AlertBanner variant="error" message={loadError} />}

      {sidebarItems ? (
        <div className="flex flex-col gap-5 md:flex-row md:items-start md:gap-5 lg:gap-6">
          {/* Mobile workspace drawer trigger bar */}
          <div className="border border-swiss-black bg-white md:hidden">
            <button
              type="button"
              onClick={() => setDrawerOpenPath(location.pathname)}
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-workspace-drawer"
              className="flex min-h-[48px] w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-swiss-surface"
            >
              <span className="flex min-w-0 items-center gap-2.5 font-display text-xs font-bold uppercase tracking-[0.12em] text-swiss-black">
                <Menu className="h-4 w-4 shrink-0 text-swiss-red" />
                <span className="truncate">{activeItemLabel}</span>
              </span>
              <span className="shrink-0 border border-swiss-black px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-swiss-black">
                Menu
              </span>
            </button>
          </div>

          {/* Mobile slide-out navigation drawer */}
          {mobileMenuOpen && (
            <div className="fixed inset-0 z-50 md:hidden">
              <div
                aria-hidden="true"
                onClick={() => setDrawerOpenPath(null)}
                className="fixed inset-0 bg-black/55"
              />
              <aside
                id="mobile-workspace-drawer"
                role="dialog"
                aria-modal="true"
                aria-label={`${profile.role} Dashboard Drawer`}
                className="fixed inset-y-0 left-0 z-50 flex w-[min(86vw,320px)] flex-col border-r border-swiss-black bg-white"
              >
                <div className="flex items-start justify-between gap-3 border-b border-swiss-black bg-swiss-surface px-4 py-4">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-swiss-red">
                        {profile.role} WORKSPACE
                      </span>
                      {isDemoProfile(profile) && (
                        <span className="bg-swiss-red px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-white">
                          DEMO
                        </span>
                      )}
                    </div>
                    <p className="truncate font-display text-sm font-bold text-swiss-black">
                      {profile.full_name}
                    </p>
                    <p className="truncate font-mono text-[11px] text-swiss-muted">
                      {profile.email}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDrawerOpenPath(null)}
                    aria-label="Close dashboard navigation drawer"
                    className="inline-flex h-10 w-10 shrink-0 items-center justify-center border border-swiss-black bg-white text-swiss-black hover:bg-swiss-black hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto">
                  {renderSidebarLinks(true)}
                </div>
              </aside>
            </div>
          )}

          {/* Tablet / Laptop / Desktop sticky left sidebar */}
          <aside className="hidden shrink-0 border border-swiss-black bg-white md:sticky md:top-20 md:block md:w-52 lg:w-56 xl:w-64">
            <div className="border-b border-swiss-black bg-swiss-surface px-4 py-3">
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-swiss-red">
                {profile.role} WORKSPACE
              </p>
              <p className="truncate font-display text-xs font-bold text-swiss-black">
                {profile.full_name}
              </p>
            </div>
            {renderSidebarLinks(false)}
          </aside>

          {/* Main Section Canvas */}
          <div className="min-w-0 flex-1 space-y-6 sm:space-y-8">
            {activeSection === 'notifications' ? (
              <NotificationBar defaultOpen />
            ) : activeSection === 'profile' ? (
              permissionsAndProfileContent
            ) : (
              <>
                {unreadCount > 0 && activeSection === 'overview' && <NotificationBar />}
                {children}
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-6 sm:space-y-8">
          {permissionsAndProfileContent}
          <NotificationBar />
          {children}
        </div>
      )}
    </div>
  );
}
