import { useCallback, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { DashboardCharts } from '../../components/dashboard/DashboardCharts';
import {
  DashboardShell,
  SidebarNavItem,
} from '../../components/dashboard/DashboardShell';
import { FoundItemDetailPanel } from '../../components/user/FoundItemDetailPanel';
import { FoundItemsCatalogSearch } from '../../components/user/FoundItemsCatalogSearch';
import { LostItemReportForm } from '../../components/user/LostItemReportForm';
import { LostItemsCatalogSearch } from '../../components/user/LostItemsCatalogSearch';
import { MyLostItemsPanel } from '../../components/user/MyLostItemsPanel';
import { MyMatchesAndClaimsPanel } from '../../components/user/MyMatchesAndClaimsPanel';
import { DiscoveryLostDetailPanel } from '../../components/user/DiscoveryLostDetailPanel';
import { NearbyItemsDiscoveryPage } from '../../components/user/NearbyItemsDiscoveryPage';
import { UserLocationPage } from '../../components/user/UserLocationPage';
import { useNotifications } from '../../context/useNotifications';
import { DashboardPayload, RecentActivityItem } from '../../types/auth';

export function UserDashboardPage() {
  const { section, itemId, lostItemId } = useParams<{
    section?: string;
    itemId?: string;
    lostItemId?: string;
  }>();
  const navigate = useNavigate();
  const { unreadCount } = useNotifications();

  const [reportsRefreshSignal, setReportsRefreshSignal] = useState(0);
  const [opsRefreshSignal, setOpsRefreshSignal] = useState(0);
  const [metrics, setMetrics] = useState<DashboardPayload['userMetrics']>();
  const [charts, setCharts] = useState<DashboardPayload['charts']>();
  const [recentActivity, setRecentActivity] = useState<RecentActivityItem[]>([]);

  const activeSection = itemId
    ? 'browse'
    : lostItemId
      ? 'nearby'
      : section || 'overview';

  const handleDashboardLoaded = useCallback((payload: DashboardPayload) => {
    setMetrics(payload.userMetrics);
    setCharts(payload.charts);
    setRecentActivity(payload.recentActivity ?? []);
  }, []);

  const triggerRefreshAll = () => {
    setReportsRefreshSignal((prev) => prev + 1);
    setOpsRefreshSignal((prev) => prev + 1);
  };

  const sidebarItems: SidebarNavItem[] = [
    { id: 'overview', label: 'Dashboard', to: '/dashboard/user' },
    { id: 'report-lost', label: 'Report Lost Item', to: '/dashboard/user/report-lost' },
    { id: 'browse', label: 'Browse Found Items', to: '/dashboard/user/browse' },
    { id: 'browse-lost', label: 'Browse Lost Items', to: '/dashboard/user/browse-lost' },
    { id: 'nearby', label: 'Nearby Items', to: '/dashboard/user/nearby' },
    { id: 'my-reports', label: 'My Lost Reports', to: '/dashboard/user/my-reports' },
    {
      id: 'matches',
      label: 'Matching Items',
      to: '/dashboard/user/matches',
      badgeCount: metrics?.matchingCandidates,
    },
    {
      id: 'claims',
      label: 'My Claims',
      to: '/dashboard/user/claims',
      badgeCount: metrics?.pendingClaims,
    },
    {
      id: 'notifications',
      label: 'Notifications',
      to: '/dashboard/user/notifications',
      badgeCount: unreadCount,
    },
    { id: 'location', label: 'Location Settings', to: '/dashboard/user/location' },
    { id: 'profile', label: 'Profile', to: '/dashboard/user/profile' },
  ];

  return (
    <DashboardShell
      index="01"
      roleTitle="User Dashboard"
      endpoint="/dashboard/user"
      subtitle="Authorized workspace for reporting lost belongings, searching custody items, submitting claims, and tracking recovery."
      sidebarItems={sidebarItems}
      activeSection={activeSection}
      onDataLoaded={handleDashboardLoaded}
    >
      {itemId ? (
        <FoundItemDetailPanel
          itemId={itemId}
          onBack={() => navigate('/dashboard/user/browse')}
          onOpenRelatedItem={(relId) => navigate(`/dashboard/user/items/${relId}`)}
          onClaimSubmitted={triggerRefreshAll}
        />
      ) : lostItemId ? (
        <DiscoveryLostDetailPanel
          itemId={lostItemId}
          onBack={() => navigate(-1)}
        />
      ) : activeSection === 'location' ? (
        <UserLocationPage />
      ) : activeSection === 'nearby' ? (
        <NearbyItemsDiscoveryPage
          onOpenFoundItem={(id) => navigate(`/dashboard/user/items/${id}`)}
          onOpenLostItem={(id) => navigate(`/dashboard/user/nearby/lost/${id}`)}
        />
      ) : activeSection === 'report-lost' ? (
        <LostItemReportForm
          onReported={() => {
            triggerRefreshAll();
          }}
        />
      ) : activeSection === 'browse' ? (
        <FoundItemsCatalogSearch
          refreshSignal={opsRefreshSignal}
          onClaimSubmitted={triggerRefreshAll}
          onViewDetails={(id) => navigate(`/dashboard/user/items/${id}`)}
        />
      ) : activeSection === 'browse-lost' ? (
        <LostItemsCatalogSearch
          refreshSignal={reportsRefreshSignal}
          onViewDetails={(id) => navigate(`/dashboard/user/nearby/lost/${id}`)}
        />
      ) : activeSection === 'my-reports' ? (
        <MyLostItemsPanel refreshSignal={reportsRefreshSignal} />
      ) : activeSection === 'matches' ? (
        <MyMatchesAndClaimsPanel
          refreshSignal={opsRefreshSignal}
          onDataChanged={triggerRefreshAll}
          mode="MATCHES_ONLY"
        />
      ) : activeSection === 'claims' ? (
        <MyMatchesAndClaimsPanel
          refreshSignal={opsRefreshSignal}
          onDataChanged={triggerRefreshAll}
          mode="CLAIMS_ONLY"
        />
      ) : (
        <div className="space-y-6 sm:space-y-8">
          {metrics && (
            <section className="grid grid-cols-2 border-l border-t border-swiss-black sm:grid-cols-3 xl:grid-cols-5">
              {[
                { label: 'My Lost Reports', value: metrics.myLostReports },
                { label: 'Matching Candidates', value: metrics.matchingCandidates },
                { label: 'Pending Claims', value: metrics.pendingClaims },
                { label: 'Approved Claims', value: metrics.approvedClaims },
                { label: 'Recovered Items', value: metrics.recoveredItems },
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
              to="/dashboard/user/report-lost"
              className="flex min-h-[48px] items-center justify-between gap-2 border border-swiss-black bg-swiss-red p-4 font-display text-xs font-bold uppercase tracking-[0.12em] text-white hover:bg-swiss-red-dark"
            >
              <span>Report a Lost Item</span>
              <ArrowRight className="h-4 w-4 shrink-0" />
            </Link>
            <Link
              to="/dashboard/user/browse"
              className="flex min-h-[48px] items-center justify-between gap-2 border border-swiss-black bg-white p-4 font-display text-xs font-bold uppercase tracking-[0.12em] text-swiss-black hover:bg-swiss-surface"
            >
              <span>Browse Found Catalog</span>
              <ArrowRight className="h-4 w-4 shrink-0 text-swiss-red" />
            </Link>
            <Link
              to="/dashboard/user/claims"
              className="flex min-h-[48px] items-center justify-between gap-2 border border-swiss-black bg-white p-4 font-display text-xs font-bold uppercase tracking-[0.12em] text-swiss-black hover:bg-swiss-surface"
            >
              <span>Track Claims &amp; Recovery</span>
              <ArrowRight className="h-4 w-4 shrink-0 text-swiss-red" />
            </Link>
          </div>

          <DashboardCharts charts={charts} title="My Reports & Claims Analytics" />

          {recentActivity.length > 0 && (
            <section className="space-y-3 border border-swiss-black bg-white p-4 sm:p-6">
              <h2 className="font-display text-xs font-bold uppercase tracking-[0.14em] text-swiss-black">
                My Recent Activity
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
