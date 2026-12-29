import { useCallback, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { DashboardCharts } from '../../components/dashboard/DashboardCharts';
import {
  DashboardShell,
  SidebarNavItem,
} from '../../components/dashboard/DashboardShell';
import { FoundItemRegistrationForm } from '../../components/staff/FoundItemRegistrationForm';
import { StaffCustodyQueue } from '../../components/staff/StaffCustodyQueue';
import { StaffOperationsWorkspace } from '../../components/staff/StaffOperationsWorkspace';
import { StaffStorageLocationsView } from '../../components/staff/StaffStorageLocationsView';
import { FoundItemDetailPanel } from '../../components/user/FoundItemDetailPanel';
import { FoundItemsCatalogSearch } from '../../components/user/FoundItemsCatalogSearch';
import { useNotifications } from '../../context/useNotifications';
import { DashboardPayload, RecentActivityItem } from '../../types/auth';

export function StaffDashboardPage() {
  const { section, itemId } = useParams<{ section?: string; itemId?: string }>();
  const navigate = useNavigate();
  const { unreadCount } = useNotifications();

  const [queueRefreshSignal, setQueueRefreshSignal] = useState(0);
  const [metrics, setMetrics] = useState<DashboardPayload['staffMetrics']>();
  const [charts, setCharts] = useState<DashboardPayload['charts']>();
  const [recentActivity, setRecentActivity] = useState<RecentActivityItem[]>([]);

  const activeSection = itemId ? 'found-items' : section || 'overview';

  const handleDashboardLoaded = useCallback((payload: DashboardPayload) => {
    setMetrics(payload.staffMetrics);
    setCharts(payload.charts);
    setRecentActivity(payload.recentActivity ?? []);
  }, []);

  const triggerRefreshAll = () => {
    setQueueRefreshSignal((prev) => prev + 1);
  };

  const sidebarItems: SidebarNavItem[] = [
    { id: 'overview', label: 'Dashboard', to: '/dashboard/staff' },
    {
      id: 'register-found',
      label: 'Register Found Item',
      to: '/dashboard/staff/register-found',
    },
    { id: 'found-items', label: 'Found Items', to: '/dashboard/staff/found-items' },
    { id: 'custody-queue', label: 'Custody Queue', to: '/dashboard/staff/custody-queue' },
    { id: 'lost-reports', label: 'Lost Reports', to: '/dashboard/staff/lost-reports' },
    {
      id: 'matches',
      label: 'Matching Review',
      to: '/dashboard/staff/matches',
      badgeCount: metrics?.pendingMatches,
    },
    {
      id: 'claims',
      label: 'Claims Management',
      to: '/dashboard/staff/claims',
      badgeCount: metrics?.pendingClaims,
    },
    {
      id: 'handovers',
      label: 'Handovers',
      to: '/dashboard/staff/handovers',
      badgeCount: metrics?.itemsAwaitingHandover,
    },
    {
      id: 'storage-locations',
      label: 'Storage Locations',
      to: '/dashboard/staff/storage-locations',
    },
    {
      id: 'notifications',
      label: 'Notifications',
      to: '/dashboard/staff/notifications',
      badgeCount: unreadCount,
    },
    { id: 'profile', label: 'Profile', to: '/dashboard/staff/profile' },
  ];

  return (
    <DashboardShell
      index="02"
      roleTitle="Staff Operations Dashboard"
      endpoint="/dashboard/staff"
      subtitle="Authorized workspace for custody intake, found item logging, match review, claim verification, and handover execution."
      sidebarItems={sidebarItems}
      activeSection={activeSection}
      onDataLoaded={handleDashboardLoaded}
    >
      {itemId ? (
        <FoundItemDetailPanel
          itemId={itemId}
          onBack={() => navigate('/dashboard/staff/found-items')}
          onOpenRelatedItem={(relId) => navigate(`/dashboard/staff/items/${relId}`)}
        />
      ) : activeSection === 'register-found' ? (
        <FoundItemRegistrationForm onRegistered={triggerRefreshAll} />
      ) : activeSection === 'found-items' ? (
        <FoundItemsCatalogSearch
          refreshSignal={queueRefreshSignal}
          onClaimSubmitted={triggerRefreshAll}
          onViewDetails={(id) => navigate(`/dashboard/staff/items/${id}`)}
        />
      ) : activeSection === 'custody-queue' ? (
        <StaffCustodyQueue refreshSignal={queueRefreshSignal} />
      ) : activeSection === 'lost-reports' ? (
        <StaffOperationsWorkspace
          refreshSignal={queueRefreshSignal}
          onDataUpdated={triggerRefreshAll}
          controlledTab="LOST_REPORTS"
        />
      ) : activeSection === 'matches' ? (
        <StaffOperationsWorkspace
          refreshSignal={queueRefreshSignal}
          onDataUpdated={triggerRefreshAll}
          controlledTab="MATCHES"
        />
      ) : activeSection === 'claims' ? (
        <StaffOperationsWorkspace
          refreshSignal={queueRefreshSignal}
          onDataUpdated={triggerRefreshAll}
          controlledTab="CLAIMS"
        />
      ) : activeSection === 'handovers' ? (
        <StaffOperationsWorkspace
          refreshSignal={queueRefreshSignal}
          onDataUpdated={triggerRefreshAll}
          controlledTab="HANDOVERS"
        />
      ) : activeSection === 'storage-locations' ? (
        <StaffStorageLocationsView />
      ) : (
        <div className="space-y-6 sm:space-y-8">
          {metrics && (
            <section className="grid grid-cols-2 border-l border-t border-swiss-black sm:grid-cols-3 xl:grid-cols-5">
              {[
                { label: 'Found Custody Items', value: metrics.registeredFoundItems },
                { label: 'Pending Matches', value: metrics.pendingMatches },
                { label: 'Pending Claims', value: metrics.pendingClaims },
                { label: 'Awaiting Handover', value: metrics.itemsAwaitingHandover },
                { label: 'Active Lost Reports', value: metrics.activeLostReports },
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
            </section>
          )}

          <div className="grid grid-cols-1 gap-3 sm:gap-4 lg:grid-cols-3">
            <Link
              to="/dashboard/staff/register-found"
              className="flex min-h-[48px] items-center justify-between gap-2 border border-swiss-black bg-swiss-red p-4 font-display text-xs font-bold uppercase tracking-[0.12em] text-white hover:bg-swiss-red-dark"
            >
              <span>Register Found Item</span>
              <ArrowRight className="h-4 w-4 shrink-0" />
            </Link>
            <Link
              to="/dashboard/staff/claims"
              className="flex min-h-[48px] items-center justify-between gap-2 border border-swiss-black bg-white p-4 font-display text-xs font-bold uppercase tracking-[0.12em] text-swiss-black hover:bg-swiss-surface"
            >
              <span>Review Ownership Claims</span>
              <ArrowRight className="h-4 w-4 shrink-0 text-swiss-red" />
            </Link>
            <Link
              to="/dashboard/staff/handovers"
              className="flex min-h-[48px] items-center justify-between gap-2 border border-swiss-black bg-white p-4 font-display text-xs font-bold uppercase tracking-[0.12em] text-swiss-black hover:bg-swiss-surface"
            >
              <span>Record Custody Handover</span>
              <ArrowRight className="h-4 w-4 shrink-0 text-swiss-red" />
            </Link>
          </div>

          <DashboardCharts charts={charts} title="Operations Telemetry" />

          {recentActivity.length > 0 && (
            <section className="space-y-3 border border-swiss-black bg-white p-4 sm:p-6">
              <h2 className="font-display text-xs font-bold uppercase tracking-[0.14em] text-swiss-black">
                My Operational Activity
              </h2>
              <ul className="divide-y divide-swiss-line text-xs">
                {recentActivity.map((act) => (
                  <li
                    key={act.id}
                    className="flex flex-col gap-1 py-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-2"
                  >
                    <span className="min-w-0 break-words font-mono font-semibold text-swiss-black">
                      {act.action}{' '}
                      <span className="text-swiss-muted">({act.entity_type})</span>
                    </span>
                    <span className="shrink-0 font-mono text-[11px] text-swiss-muted">
                      {new Date(act.created_at).toLocaleString()}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </DashboardShell>
  );
}
