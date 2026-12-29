import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowRight, Loader2, Plus, RefreshCw, Search, Shield, UserPlus, Users } from 'lucide-react';
import { AdminOperationsPanels } from '../../components/admin/AdminOperationsPanels';
import { AdminSystemSettingsPanel } from '../../components/admin/AdminSystemSettingsPanel';
import { StorageLocationsManager } from '../../components/admin/StorageLocationsManager';
import { DashboardCharts } from '../../components/dashboard/DashboardCharts';
import {
  DashboardShell,
  SidebarNavItem,
} from '../../components/dashboard/DashboardShell';
import { StaffOperationsWorkspace } from '../../components/staff/StaffOperationsWorkspace';
import { AlertBanner } from '../../components/ui/AlertBanner';
import { PasswordInput } from '../../components/ui/PasswordInput';
import { FoundItemDetailPanel } from '../../components/user/FoundItemDetailPanel';
import { FoundItemsCatalogSearch } from '../../components/user/FoundItemsCatalogSearch';
import { useAuth } from '../../context/useAuth';
import { apiClient, extractApiErrorMessage } from '../../lib/api';
import {
  validateEmailField,
  validateFullNameField,
  validateOptionalPhoneField,
  validatePasswordStrength,
} from '../../lib/validation';
import {
  ApiSuccessResponse,
  DashboardPayload,
  isDemoProfile,
  UserProfile,
  UserRole,
} from '../../types/auth';

const ALL_ROLES: UserRole[] = ['USER', 'STAFF', 'ADMIN'];

export function AdminDashboardPage() {
  const { section, itemId } = useParams<{ section?: string; itemId?: string }>();
  const navigate = useNavigate();
  const { profile: currentAdmin } = useAuth();
  const isDemoAdmin = isDemoProfile(currentAdmin);

  const activeSection = itemId ? 'found-items' : section || 'overview';

  const [summary, setSummary] = useState<DashboardPayload['userSummary']>();
  const [adminMetrics, setAdminMetrics] = useState<DashboardPayload['adminMetrics']>();
  const [charts, setCharts] = useState<DashboardPayload['charts']>();
  const [smtpStatus, setSmtpStatus] = useState<DashboardPayload['smtpStatus']>();
  const [opsRefreshSignal, setOpsRefreshSignal] = useState(0);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [roleFilter, setRoleFilter] = useState<'ALL' | UserRole>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [usersError, setUsersError] = useState<string | null>(null);
  const [actionBanner, setActionBanner] = useState<{
    variant: 'success' | 'error';
    message: string;
  } | null>(null);
  const [updatingUserId, setUpdatingUserId] = useState<string | null>(null);

  const [createMode, setCreateMode] = useState<'USER_ONLY' | 'ANY_ROLE' | null>(null);
  const [newFullName, setNewFullName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newDepartment, setNewDepartment] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('STAFF');
  const [createErrors, setCreateErrors] = useState<Record<string, string | null>>({});
  const [creating, setCreating] = useState(false);

  const handleDashboardData = useCallback((payload: DashboardPayload) => {
    setSummary(payload.userSummary);
    setAdminMetrics(payload.adminMetrics);
    setCharts(payload.charts);
    setSmtpStatus(payload.smtpStatus);
  }, []);

  const refreshSummary = useCallback(async () => {
    try {
      const res = await apiClient.get<ApiSuccessResponse<DashboardPayload>>(
        '/dashboard/admin',
      );
      setSummary(res.data.data.userSummary);
      setAdminMetrics(res.data.data.adminMetrics);
      setCharts(res.data.data.charts);
      setSmtpStatus(res.data.data.smtpStatus);
    } catch {
      // Summary refresh is secondary to user list updates.
    }
  }, []);

  const fetchUsers = useCallback(async () => {
    setLoadingUsers(true);
    setUsersError(null);
    try {
      const response = await apiClient.get<
        ApiSuccessResponse<{ users: UserProfile[] }>
      >('/admin/users', {
        params: {
          ...(roleFilter !== 'ALL' ? { role: roleFilter } : {}),
          ...(searchQuery.trim() ? { search: searchQuery.trim() } : {}),
        },
      });
      setUsers(response.data.data.users);
    } catch (err) {
      setUsersError(extractApiErrorMessage(err, 'Unable to load user directory.'));
    } finally {
      setLoadingUsers(false);
    }
  }, [roleFilter, searchQuery]);

  useEffect(() => {
    let active = true;
    const loadUsers = async () => {
      try {
        const response = await apiClient.get<
          ApiSuccessResponse<{ users: UserProfile[] }>
        >('/admin/users', {
          params: {
            ...(roleFilter !== 'ALL' ? { role: roleFilter } : {}),
            ...(searchQuery.trim() ? { search: searchQuery.trim() } : {}),
          },
        });
        if (active) {
          setUsers(response.data.data.users);
          setUsersError(null);
        }
      } catch (err) {
        if (active) {
          setUsersError(extractApiErrorMessage(err, 'Unable to load user directory.'));
        }
      } finally {
        if (active) {
          setLoadingUsers(false);
        }
      }
    };

    void loadUsers();
    return () => {
      active = false;
    };
  }, [roleFilter, searchQuery]);

  const openCreatePanel = (mode: 'USER_ONLY' | 'ANY_ROLE') => {
    setCreateErrors({});
    setActionBanner(null);
    if (createMode === mode) {
      setCreateMode(null);
      return;
    }
    setNewRole(mode === 'USER_ONLY' ? 'USER' : 'STAFF');
    setCreateMode(mode);
  };

  const handleCreateUser = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!createMode || creating) {
      return;
    }
    setActionBanner(null);

    const errors: Record<string, string | null> = {
      fullName: validateFullNameField(newFullName),
      email: validateEmailField(newEmail),
      phone: validateOptionalPhoneField(newPhone),
      password: validatePasswordStrength(newPassword),
    };

    if (Object.values(errors).some(Boolean)) {
      setCreateErrors(errors);
      return;
    }

    setCreateErrors({});
    setCreating(true);

    const isUserOnly = createMode === 'USER_ONLY';
    const endpoint = isUserOnly ? '/admin/users/user' : '/admin/users';

    try {
      const response = await apiClient.post<
        ApiSuccessResponse<{ user: UserProfile; emailConfirmed?: boolean }>
      >(endpoint, {
        fullName: newFullName.trim(),
        email: newEmail.trim(),
        phone: newPhone.trim() || undefined,
        department: newDepartment.trim() || undefined,
        password: newPassword,
        role: isUserOnly ? 'USER' : newRole,
      });

      const created = response.data.data.user;
      const confirmedNote = response.data.data.emailConfirmed !== false
        ? ' Email auto-confirmed in Supabase Auth for immediate login.'
        : '';
      setActionBanner({
        variant: 'success',
        message: `Created ${created.role} account for ${created.email} (active profile in public.profiles).${confirmedNote}`,
      });
      setNewFullName('');
      setNewEmail('');
      setNewPhone('');
      setNewDepartment('');
      setNewPassword('');
      setNewRole('STAFF');
      setCreateMode(null);
      await Promise.all([fetchUsers(), refreshSummary()]);
    } catch (err) {
      setActionBanner({
        variant: 'error',
        message: extractApiErrorMessage(err, 'Failed to create user account.'),
      });
    } finally {
      setCreating(false);
    }
  };

  const handleUpdateUser = async (
    target: UserProfile,
    updates: { role?: UserRole; isActive?: boolean },
  ) => {
    setActionBanner(null);
    setUpdatingUserId(target.id);

    try {
      const response = await apiClient.patch<
        ApiSuccessResponse<{ user: UserProfile }>
      >(`/admin/users/${target.id}/role`, updates);

      const updated = response.data.data.user;
      setUsers((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      );
      setActionBanner({
        variant: 'success',
        message: `Updated ${updated.email}: role=${updated.role}, status=${updated.is_active ? 'active' : 'inactive'}.`,
      });
      await refreshSummary();
    } catch (err) {
      setActionBanner({
        variant: 'error',
        message: extractApiErrorMessage(err, 'Failed to update user permissions.'),
      });
    } finally {
      setUpdatingUserId(null);
    }
  };

  const sidebarItems: SidebarNavItem[] = [
    { id: 'overview', label: 'Dashboard', to: '/dashboard/admin' },
    { id: 'users', label: 'User Management', to: '/dashboard/admin/users' },
    {
      id: 'staff',
      label: 'Staff Management',
      to: '/dashboard/admin/staff',
      badgeCount: adminMetrics?.activeStaff,
    },
    { id: 'lost-items', label: 'Lost Items', to: '/dashboard/admin/lost-items' },
    { id: 'found-items', label: 'Found Items', to: '/dashboard/admin/found-items' },
    {
      id: 'matches',
      label: 'Matching Management',
      to: '/dashboard/admin/matches',
      badgeCount: adminMetrics?.pendingMatches,
    },
    {
      id: 'claims',
      label: 'Claims',
      to: '/dashboard/admin/claims',
      badgeCount: adminMetrics?.pendingClaims,
    },
    { id: 'handovers', label: 'Handovers', to: '/dashboard/admin/handovers' },
    {
      id: 'storage-locations',
      label: 'Storage Locations',
      to: '/dashboard/admin/storage-locations',
    },
    {
      id: 'reports',
      label: 'Reports & Analytics',
      to: '/dashboard/admin/reports',
    },
    { id: 'audit-logs', label: 'Audit Logs', to: '/dashboard/admin/audit-logs' },
    { id: 'settings', label: 'System Settings', to: '/dashboard/admin/settings' },
  ];

  const staffAndAdminUsers = users.filter(
    (u) => u.role === 'STAFF' || u.role === 'ADMIN',
  );

  return (
    <DashboardShell
      index="03"
      roleTitle="Admin Governance Dashboard"
      endpoint="/dashboard/admin"
      subtitle="Administrative control center for managing staff accounts, role assignments, and system-wide access policies."
      sidebarItems={sidebarItems}
      activeSection={activeSection}
      onDataLoaded={handleDashboardData}
    >
      {itemId ? (
        <FoundItemDetailPanel
          itemId={itemId}
          onBack={() => navigate('/dashboard/admin/found-items')}
          onOpenRelatedItem={(relId) => navigate(`/dashboard/admin/items/${relId}`)}
        />
      ) : activeSection === 'overview' ? (
        <div className="space-y-6 sm:space-y-8">
          {summary && (
            <section className="space-y-4">
              <div className="grid grid-cols-2 border-l border-t border-swiss-black sm:grid-cols-3 xl:grid-cols-6">
                {[
                  { label: 'Total Users', value: adminMetrics?.totalUsers ?? summary.total },
                  { label: 'Active Staff', value: adminMetrics?.activeStaff ?? summary.STAFF },
                  { label: 'Lost Reports', value: adminMetrics?.lostItems ?? 0 },
                  { label: 'Found Items', value: adminMetrics?.foundItems ?? 0 },
                  { label: 'Pending Claims', value: adminMetrics?.pendingClaims ?? 0 },
                  { label: 'Recoveries', value: adminMetrics?.completedRecoveries ?? 0 },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="min-w-0 border-b border-r border-swiss-black bg-white p-3.5 sm:p-4"
                  >
                    <p className="font-mono text-[10px] uppercase tracking-wider text-swiss-muted sm:text-[11px]">
                      {stat.label}
                    </p>
                    <p className="mt-2 font-display text-xl font-bold text-swiss-black sm:text-2xl">
                      {stat.value}
                    </p>
                  </div>
                ))}
              </div>

              {smtpStatus && !smtpStatus.transactionalSmtpConfigured && (
                <p className="break-words border border-swiss-line bg-swiss-surface px-4 py-2.5 font-mono text-[11px] text-swiss-muted">
                  Transactional SMTP note: configure backend SMTP_* variables + a verified Resend sending domain in Supabase Auth SMTP Settings for multi-recipient automated notification emails and public USER email confirmation.
                </p>
              )}
            </section>
          )}

          <div className="flex flex-col gap-3 border border-swiss-black bg-swiss-surface p-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-6">
            <p className="min-w-0 font-mono text-xs text-swiss-ink">
              Authorized administrators can also log and manage found items in the Staff Operations portal.
            </p>
            <Link
              to="/dashboard/staff"
              className="inline-flex min-h-[42px] w-full shrink-0 items-center justify-center gap-2 border border-swiss-black bg-white px-4 py-2 font-display text-xs font-semibold uppercase tracking-[0.12em] text-swiss-black transition-colors hover:bg-swiss-red hover:text-white sm:w-auto"
            >
              <span>Open Found Items Workspace</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <DashboardCharts charts={charts} title="System Analytics & Recovery Trends" />
        </div>
      ) : activeSection === 'staff' ? (
        <section className="min-w-0 space-y-6 border border-swiss-black bg-white p-4 sm:p-6">
          <div className="flex flex-col gap-4 border-b border-swiss-line pb-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex min-w-0 items-start gap-2 sm:items-center">
              <Shield className="mt-0.5 h-4 w-4 shrink-0 text-swiss-red sm:mt-0" />
              <div className="min-w-0">
                <h2 className="font-display text-sm font-bold uppercase tracking-[0.14em]">
                  Staff Roster &amp; Permissions Oversight
                </h2>
                <p className="font-mono text-[11px] text-swiss-muted">
                  Manage active STAFF and ADMIN accounts and operational privileges ({staffAndAdminUsers.length})
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 sm:gap-3">
              <button
                type="button"
                onClick={() => void fetchUsers()}
                disabled={loadingUsers}
                className="inline-flex min-h-[40px] items-center gap-2 border border-swiss-black px-3.5 py-2 font-display text-xs font-semibold uppercase tracking-[0.12em] text-swiss-black hover:bg-swiss-surface"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingUsers ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
              <Link
                to="/dashboard/admin/users"
                className="inline-flex min-h-[40px] items-center gap-2 bg-swiss-black px-4 py-2 font-display text-xs font-semibold uppercase tracking-[0.12em] text-white hover:bg-swiss-red"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Provision / Edit Roles</span>
              </Link>
            </div>
          </div>

          {actionBanner && (
            <AlertBanner variant={actionBanner.variant} message={actionBanner.message} />
          )}

          {isDemoAdmin && (
            <AlertBanner
              variant="info"
              message="Demo Sandbox restriction: Demo ADMIN cannot promote, provision, or deactivate staff accounts."
            />
          )}

          {/* Mobile card layout for Staff Roster */}
          <div className="space-y-3 md:hidden">
            {staffAndAdminUsers.length === 0 ? (
              <p className="border border-swiss-line bg-swiss-surface p-4 font-mono text-xs text-swiss-muted">
                No privileged staff or admin accounts found.
              </p>
            ) : (
              staffAndAdminUsers.map((member) => {
                const isSelf = member.id === currentAdmin?.id;
                const isUpdating = updatingUserId === member.id;
                return (
                  <article
                    key={member.id}
                    className="space-y-3 border border-swiss-black bg-swiss-surface p-4 text-sm"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-medium text-swiss-black">
                          {member.full_name}
                          {isSelf && (
                            <span className="ml-2 font-mono text-[10px] uppercase text-swiss-red">
                              (You)
                            </span>
                          )}
                        </p>
                        <p className="break-all font-mono text-xs text-swiss-muted">
                          {member.email}
                        </p>
                        <p className="mt-1 font-mono text-[11px] text-swiss-muted">
                          Dept: {member.department ?? 'Operations'}
                        </p>
                      </div>
                      <span className="shrink-0 border border-swiss-black bg-white px-2 py-0.5 font-mono text-[10px] font-bold uppercase">
                        {member.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <select
                        aria-label={`Mobile staff role for ${member.email}`}
                        value={member.role}
                        disabled={isSelf || isUpdating || isDemoAdmin}
                        onChange={(e) =>
                          void handleUpdateUser(member, {
                            role: e.target.value as UserRole,
                          })
                        }
                        className="min-h-[40px] w-full border border-swiss-black bg-white px-3 py-1.5 font-mono text-xs disabled:opacity-60"
                      >
                        {ALL_ROLES.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        disabled={isSelf || isUpdating || isDemoAdmin}
                        onClick={() =>
                          void handleUpdateUser(member, {
                            isActive: !member.is_active,
                          })
                        }
                        className="min-h-[40px] w-full border border-swiss-black bg-white px-3 py-1.5 font-mono text-xs uppercase hover:bg-swiss-surface disabled:opacity-50"
                      >
                        {member.is_active ? 'Deactivate' : 'Activate'}
                      </button>
                    </div>
                  </article>
                );
              })
            )}
          </div>

          <div className="hidden w-full min-w-0 overflow-x-auto border border-swiss-black md:block">
            <table className="min-w-full divide-y divide-swiss-black text-left text-sm">
              <thead className="bg-swiss-surface font-mono text-[11px] uppercase tracking-wider text-swiss-black">
                <tr>
                  <th className="px-4 py-3">Staff / Admin Member</th>
                  <th className="px-4 py-3">Department</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Toggle Access</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-swiss-line bg-white">
                {staffAndAdminUsers.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-6 font-mono text-xs text-swiss-muted">
                      No privileged staff or admin accounts found.
                    </td>
                  </tr>
                ) : (
                  staffAndAdminUsers.map((member) => {
                    const isSelf = member.id === currentAdmin?.id;
                    const isUpdating = updatingUserId === member.id;
                    return (
                      <tr key={member.id}>
                        <td className="px-4 py-3">
                          <p className="font-medium text-swiss-black">
                            {member.full_name}
                            {isSelf && (
                              <span className="ml-2 font-mono text-[10px] uppercase text-swiss-red">
                                (You)
                              </span>
                            )}
                          </p>
                          <p className="font-mono text-xs text-swiss-muted">{member.email}</p>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-swiss-muted">
                          {member.department ?? 'Operations'}
                        </td>
                        <td className="px-4 py-3">
                          <select
                            aria-label={`Staff role for ${member.email}`}
                            value={member.role}
                            disabled={isSelf || isUpdating || isDemoAdmin}
                            onChange={(e) =>
                              void handleUpdateUser(member, {
                                role: e.target.value as UserRole,
                              })
                            }
                            className="border border-swiss-black bg-white px-2.5 py-1 font-mono text-xs disabled:opacity-60"
                          >
                            {ALL_ROLES.map((r) => (
                              <option key={r} value={r}>
                                {r}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs uppercase">
                          {member.is_active ? 'Active' : 'Inactive'}
                        </td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            disabled={isSelf || isUpdating || isDemoAdmin}
                            onClick={() =>
                              void handleUpdateUser(member, {
                                isActive: !member.is_active,
                              })
                            }
                            className="border border-swiss-black px-3 py-1 font-mono text-xs uppercase hover:bg-swiss-surface disabled:opacity-50"
                          >
                            {member.is_active ? 'Deactivate' : 'Activate'}
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      ) : activeSection === 'storage-locations' ? (
        <StorageLocationsManager />
      ) : activeSection === 'lost-items' ? (
        <AdminOperationsPanels controlledTab="ITEMS" itemsMode="LOST" />
      ) : activeSection === 'found-items' ? (
        <div className="space-y-8">
          <AdminOperationsPanels controlledTab="ITEMS" itemsMode="FOUND" />
          <FoundItemsCatalogSearch
            refreshSignal={opsRefreshSignal}
            onClaimSubmitted={() => setOpsRefreshSignal((p) => p + 1)}
            onViewDetails={(id) => navigate(`/dashboard/admin/items/${id}`)}
          />
        </div>
      ) : activeSection === 'matches' ? (
        <div className="space-y-8">
          <StaffOperationsWorkspace
            refreshSignal={opsRefreshSignal}
            onDataUpdated={() => setOpsRefreshSignal((p) => p + 1)}
            controlledTab="MATCHES"
          />
          <AdminOperationsPanels controlledTab="MATCHES" />
        </div>
      ) : activeSection === 'claims' ? (
        <AdminOperationsPanels controlledTab="CLAIMS" />
      ) : activeSection === 'handovers' ? (
        <AdminOperationsPanels controlledTab="HANDOVERS" />
      ) : activeSection === 'reports' ? (
        <div className="space-y-8">
          <DashboardCharts charts={charts} title="PostgreSQL Operational Reports & Charts" />
          <AdminOperationsPanels controlledTab="HANDOVERS" />
        </div>
      ) : activeSection === 'audit-logs' ? (
        <AdminOperationsPanels controlledTab="AUDIT" />
      ) : activeSection === 'settings' ? (
        <AdminSystemSettingsPanel smtpStatus={smtpStatus} />
      ) : (
        <section className="min-w-0 space-y-6 border border-swiss-black bg-white p-4 sm:p-6">
        <div className="flex flex-col gap-4 border-b border-swiss-line pb-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 shrink-0 text-swiss-red" />
            <h2 className="font-display text-sm font-bold uppercase tracking-[0.14em]">
              User &amp; Role Management
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => void fetchUsers()}
              disabled={loadingUsers}
              className="inline-flex min-h-[40px] items-center gap-2 border border-swiss-black px-3.5 py-2 font-display text-xs font-semibold uppercase tracking-[0.12em] text-swiss-black hover:bg-swiss-surface"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingUsers ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>

            <button
              type="button"
              disabled={isDemoAdmin}
              title={
                isDemoAdmin
                  ? 'Disabled in Demo Sandbox mode'
                  : 'Create a verified USER account'
              }
              onClick={() => openCreatePanel('USER_ONLY')}
              className={`inline-flex min-h-[40px] items-center gap-2 px-4 py-2 font-display text-xs font-semibold uppercase tracking-[0.12em] disabled:cursor-not-allowed disabled:opacity-50 ${
                createMode === 'USER_ONLY'
                  ? 'bg-swiss-black text-white'
                  : 'bg-swiss-red text-white hover:bg-swiss-red-dark'
              }`}
            >
              <UserPlus className="h-3.5 w-3.5 shrink-0" />
              <span>{createMode === 'USER_ONLY' ? 'Close USER Form' : 'Create USER Account'}</span>
            </button>

            <button
              type="button"
              disabled={isDemoAdmin}
              title={
                isDemoAdmin
                  ? 'Disabled in Demo Sandbox mode'
                  : 'Provision a Staff or Admin account'
              }
              onClick={() => openCreatePanel('ANY_ROLE')}
              className="inline-flex min-h-[40px] items-center gap-2 border border-swiss-black bg-white px-4 py-2 font-display text-xs font-semibold uppercase tracking-[0.12em] text-swiss-black hover:bg-swiss-surface disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5 shrink-0" />
              <span>{createMode === 'ANY_ROLE' ? 'Close Form' : 'Provision Staff / Role'}</span>
            </button>
          </div>
        </div>

        {isDemoAdmin && (
          <AlertBanner
            variant="info"
            message="Demo Sandbox restriction: Demo ADMIN can inspect sandbox accounts only. Creating accounts, changing roles, or deactivating profiles is disabled and enforced by the backend."
          />
        )}

        {actionBanner && (
          <AlertBanner variant={actionBanner.variant} message={actionBanner.message} />
        )}

        {createMode && (
          <form
            onSubmit={(e) => void handleCreateUser(e)}
            className="space-y-4 border border-swiss-black bg-swiss-surface p-4 sm:p-5"
            noValidate
          >
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <p className="font-display text-xs font-bold uppercase tracking-[0.14em] text-swiss-black">
                {createMode === 'USER_ONLY'
                  ? 'Create Verified USER Account (Admin Only)'
                  : 'Create Managed Account'}
              </p>
              <span className="font-mono text-[10px] uppercase tracking-wider text-swiss-muted">
                Auto-confirmed in Supabase Auth · Public signup verification unchanged
              </span>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="admin-create-name"
                  className="block font-display text-xs font-semibold uppercase tracking-[0.14em]"
                >
                  Full Name
                </label>
                <input
                  id="admin-create-name"
                  type="text"
                  disabled={creating}
                  value={newFullName}
                  onChange={(e) => setNewFullName(e.target.value)}
                  className="w-full border border-swiss-black bg-white px-3 py-2 text-sm focus:border-swiss-red focus:outline-none disabled:opacity-70"
                />
                {createErrors.fullName && (
                  <p className="font-mono text-[11px] text-swiss-red">
                    {createErrors.fullName}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="admin-create-email"
                  className="block font-display text-xs font-semibold uppercase tracking-[0.14em]"
                >
                  Email
                </label>
                <input
                  id="admin-create-email"
                  type="email"
                  disabled={creating}
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  className="w-full border border-swiss-black bg-white px-3 py-2 text-sm focus:border-swiss-red focus:outline-none disabled:opacity-70"
                />
                {createErrors.email && (
                  <p className="font-mono text-[11px] text-swiss-red">
                    {createErrors.email}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="admin-create-role"
                  className="block font-display text-xs font-semibold uppercase tracking-[0.14em]"
                >
                  Assigned Role
                </label>
                {createMode === 'USER_ONLY' ? (
                  <div
                    id="admin-create-role"
                    className="border border-swiss-black bg-white px-3 py-2 font-mono text-sm font-bold text-swiss-black"
                  >
                    USER (Standard Account · Active)
                  </div>
                ) : (
                  <select
                    id="admin-create-role"
                    disabled={creating}
                    value={newRole}
                    onChange={(e) => setNewRole(e.target.value as UserRole)}
                    className="w-full border border-swiss-black bg-white px-3 py-2 text-sm focus:border-swiss-red focus:outline-none disabled:opacity-70"
                  >
                    {ALL_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="admin-create-phone"
                  className="block font-display text-xs font-semibold uppercase tracking-[0.14em]"
                >
                  Phone (Optional)
                </label>
                <input
                  id="admin-create-phone"
                  type="tel"
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  className="w-full border border-swiss-black bg-white px-3 py-2 text-sm focus:border-swiss-red focus:outline-none"
                />
                {createErrors.phone && (
                  <p className="font-mono text-[11px] text-swiss-red">
                    {createErrors.phone}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="admin-create-department"
                  className="block font-display text-xs font-semibold uppercase tracking-[0.14em]"
                >
                  Department (Optional)
                </label>
                <input
                  id="admin-create-department"
                  type="text"
                  value={newDepartment}
                  onChange={(e) => setNewDepartment(e.target.value)}
                  className="w-full border border-swiss-black bg-white px-3 py-2 text-sm focus:border-swiss-red focus:outline-none"
                />
              </div>

              <PasswordInput
                id="admin-create-password"
                label="Initial Password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Strong password"
                error={createErrors.password}
              />
            </div>

            <button
              type="submit"
              disabled={creating}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 bg-swiss-black px-5 py-2.5 font-display text-xs font-semibold uppercase tracking-[0.14em] text-white hover:bg-swiss-red disabled:opacity-60 sm:w-auto"
            >
              {creating && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{creating ? 'Creating Account...' : 'Create Managed Account'}</span>
            </button>
          </form>
        )}

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 sm:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-swiss-muted" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter by name or email..."
              className="w-full border border-swiss-black bg-white py-2 pl-9 pr-3 text-sm focus:border-swiss-red focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            {(['ALL', ...ALL_ROLES] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRoleFilter(r)}
                className={`border px-3 py-1.5 font-mono text-xs uppercase ${
                  roleFilter === r
                    ? 'border-swiss-red bg-swiss-red text-white'
                    : 'border-swiss-black bg-white text-swiss-black hover:bg-swiss-surface'
                }`}
              >
                {r}
              </button>
            ))}
          </div>
        </div>

        {usersError && <AlertBanner variant="error" message={usersError} />}

        {/* Mobile card list for User Management */}
        <div className="space-y-3 md:hidden">
          {loadingUsers ? (
            <p className="border border-swiss-line bg-swiss-surface p-4 font-mono text-xs text-swiss-muted">
              Loading user directory...
            </p>
          ) : users.length === 0 ? (
            <p className="border border-swiss-line bg-swiss-surface p-4 font-mono text-xs text-swiss-muted">
              No matching profiles found.
            </p>
          ) : (
            users.map((user) => {
              const isSelf = currentAdmin?.id === user.id;
              const isUpdating = updatingUserId === user.id;
              return (
                <article
                  key={user.id}
                  className="space-y-3 border border-swiss-black bg-swiss-surface p-4 text-sm"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium text-swiss-black">
                        {user.full_name}
                        {isSelf && (
                          <span className="ml-2 font-mono text-[10px] uppercase text-swiss-red">
                            (You)
                          </span>
                        )}
                      </p>
                      <p className="break-all font-mono text-xs text-swiss-muted">
                        {user.email}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 border border-swiss-black bg-white px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                        user.is_active ? 'text-swiss-black' : 'text-swiss-red'
                      }`}
                    >
                      {user.is_active ? 'Active' : 'Inactive'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <select
                      aria-label={`Mobile role for ${user.email}`}
                      value={user.role}
                      disabled={isSelf || isUpdating || isDemoAdmin}
                      onChange={(e) =>
                        void handleUpdateUser(user, {
                          role: e.target.value as UserRole,
                        })
                      }
                      className="min-h-[40px] w-full border border-swiss-black bg-white px-3 py-1.5 font-mono text-xs disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {ALL_ROLES.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      disabled={isSelf || isUpdating || isDemoAdmin}
                      onClick={() =>
                        void handleUpdateUser(user, {
                          isActive: !user.is_active,
                        })
                      }
                      className="min-h-[40px] w-full border border-swiss-black bg-white px-3 py-1.5 font-mono text-xs uppercase hover:bg-swiss-surface disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {isUpdating
                        ? 'Saving...'
                        : user.is_active
                          ? 'Deactivate'
                          : 'Activate'}
                    </button>
                  </div>
                </article>
              );
            })
          )}
        </div>

        <div className="hidden w-full min-w-0 overflow-x-auto border border-swiss-black md:block">
          <table className="min-w-full divide-y divide-swiss-black text-left text-sm">
            <thead className="bg-swiss-surface font-mono text-[11px] uppercase tracking-wider text-swiss-black">
              <tr>
                <th className="px-4 py-3">Name &amp; Email</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-swiss-line bg-white">
              {loadingUsers ? (
                <tr>
                  <td colSpan={4} className="px-4 py-6 font-mono text-xs text-swiss-muted">
                    Loading user directory...
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-6 font-mono text-xs text-swiss-muted">
                    No matching profiles found.
                  </td>
                </tr>
              ) : (
                users.map((user) => {
                  const isSelf = currentAdmin?.id === user.id;
                  const isUpdating = updatingUserId === user.id;

                  return (
                    <tr key={user.id}>
                      <td className="px-4 py-3">
                        <p className="font-medium text-swiss-black">
                          {user.full_name}
                          {isSelf && (
                            <span className="ml-2 font-mono text-[10px] uppercase text-swiss-red">
                              (You)
                            </span>
                          )}
                        </p>
                        <p className="font-mono text-xs text-swiss-muted">{user.email}</p>
                      </td>
                      <td className="px-4 py-3">
                        <select
                          aria-label={`Role for ${user.email}`}
                          value={user.role}
                          disabled={isSelf || isUpdating || isDemoAdmin}
                          onChange={(e) =>
                            void handleUpdateUser(user, {
                              role: e.target.value as UserRole,
                            })
                          }
                          className="border border-swiss-black bg-white px-2.5 py-1 font-mono text-xs disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {ALL_ROLES.map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs uppercase">
                        <span
                          className={
                            user.is_active ? 'text-swiss-black' : 'text-swiss-red'
                          }
                        >
                          {user.is_active ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          disabled={isSelf || isUpdating || isDemoAdmin}
                          onClick={() =>
                            void handleUpdateUser(user, {
                              isActive: !user.is_active,
                            })
                          }
                          className="border border-swiss-black px-3 py-1 font-mono text-xs uppercase hover:bg-swiss-surface disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {isUpdating
                            ? 'Saving...'
                            : user.is_active
                              ? 'Deactivate'
                              : 'Activate'}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
      )}
    </DashboardShell>
  );
}
