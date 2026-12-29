import { useCallback, useEffect, useState } from 'react';
import { Download, FileSpreadsheet, RefreshCw, ScrollText, Search } from 'lucide-react';
import { extractApiErrorMessage } from '../../lib/api';
import { fetchFoundItemsPaginated } from '../../lib/foundItemsApi';
import {
  downloadAdminCsvReport,
  fetchAllLostReportsForOps,
  fetchAuditLogs,
  fetchClaims,
  fetchHandovers,
  fetchMatches,
} from '../../lib/operationsApi';
import { FoundItemRecord } from '../../types/foundItems';
import { LostItemRecord } from '../../types/lostItems';
import {
  AuditLogRecord,
  ClaimRecord,
  HandoverRecord,
  MatchRecord,
} from '../../types/operations';
import { CityCombobox } from '../map/CityCombobox';
import { AlertBanner } from '../ui/AlertBanner';
import { ItemImage } from '../ui/ItemImage';

export type AdminOpsTab = 'AUDIT' | 'CLAIMS' | 'MATCHES' | 'ITEMS' | 'HANDOVERS';

interface AdminOperationsPanelsProps {
  controlledTab?: AdminOpsTab;
  itemsMode?: 'BOTH' | 'LOST' | 'FOUND';
}

export function AdminOperationsPanels({
  controlledTab,
  itemsMode = 'BOTH',
}: AdminOperationsPanelsProps = {}) {
  const [internalTab, setInternalTab] = useState<AdminOpsTab>('AUDIT');
  const tab = controlledTab ?? internalTab;
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState<string | null>(null);

  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [auditSearch, setAuditSearch] = useState('');
  const [claims, setClaims] = useState<ClaimRecord[]>([]);
  const [matches, setMatches] = useState<MatchRecord[]>([]);
  const [foundItems, setFoundItems] = useState<FoundItemRecord[]>([]);
  const [lostItems, setLostItems] = useState<LostItemRecord[]>([]);
  const [handovers, setHandovers] = useState<HandoverRecord[]>([]);
  const [cityFilter, setCityFilter] = useState('');
  const [areaFilter, setAreaFilter] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [aRes, cRes, mRes, fRes, lRes, hRes] = await Promise.all([
        fetchAuditLogs({ search: auditSearch, limit: 30 }),
        fetchClaims({ limit: 30 }),
        fetchMatches({ status: 'ALL', limit: 30 }),
        fetchFoundItemsPaginated({
          limit: 25,
          city: cityFilter,
          area: areaFilter,
        }),
        fetchAllLostReportsForOps({
          city: cityFilter,
          area: areaFilter,
        }),
        fetchHandovers({ limit: 25 }),
      ]);
      setAuditLogs(aRes.items);
      setClaims(cRes.items);
      setMatches(mRes.items);
      setFoundItems(fRes.items);
      setLostItems(lRes);
      setHandovers(hRes.items);
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to load administrative oversight data.'));
    } finally {
      setLoading(false);
    }
  }, [areaFilter, auditSearch, cityFilter]);

  useEffect(() => {
    let active = true;
    const syncData = async () => {
      try {
        const [aRes, cRes, mRes, fRes, lRes, hRes] = await Promise.all([
          fetchAuditLogs({ search: auditSearch, limit: 30 }),
          fetchClaims({ limit: 30 }),
          fetchMatches({ status: 'ALL', limit: 30 }),
          fetchFoundItemsPaginated({
            limit: 25,
            city: cityFilter,
            area: areaFilter,
          }),
          fetchAllLostReportsForOps({
            city: cityFilter,
            area: areaFilter,
          }),
          fetchHandovers({ limit: 25 }),
        ]);
        if (active) {
          setAuditLogs(aRes.items);
          setClaims(cRes.items);
          setMatches(mRes.items);
          setFoundItems(fRes.items);
          setLostItems(lRes);
          setHandovers(hRes.items);
          setError(null);
        }
      } catch (err) {
        if (active) {
          setError(extractApiErrorMessage(err, 'Failed to load administrative oversight data.'));
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };
    void syncData();
    return () => {
      active = false;
    };
  }, [areaFilter, auditSearch, cityFilter]);

  const handleExport = async (
    dataset: 'found_items' | 'lost_items' | 'claims' | 'handovers',
  ) => {
    setExporting(dataset);
    setError(null);
    try {
      await downloadAdminCsvReport(dataset);
    } catch (err) {
      setError(extractApiErrorMessage(err, 'CSV export failed.'));
    } finally {
      setExporting(null);
    }
  };

  const TABS: Array<{ id: AdminOpsTab; label: string }> = [
    { id: 'AUDIT', label: `Audit Logs (${auditLogs.length})` },
    { id: 'MATCHES', label: `Matches (${matches.length})` },
    { id: 'CLAIMS', label: `All Claims (${claims.length})` },
    { id: 'ITEMS', label: `All Items (${foundItems.length}F / ${lostItems.length}L)` },
    { id: 'HANDOVERS', label: `Handovers & Exports (${handovers.length})` },
  ];

  return (
    <section className="min-w-0 space-y-6 border border-swiss-black bg-white p-4 sm:p-6">
      <div className="flex flex-col gap-4 border-b border-swiss-line pb-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-2">
          <ScrollText className="h-4 w-4 shrink-0 text-swiss-red" />
          <h2 className="font-display text-sm font-bold uppercase tracking-[0.14em]">
            System Oversight, Audit Logs &amp; Reports
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!controlledTab &&
            TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setInternalTab(t.id)}
                className={`min-h-[38px] border px-3 py-1.5 font-mono text-xs uppercase ${
                  tab === t.id
                    ? 'border-swiss-red bg-swiss-red text-white'
                    : 'border-swiss-black bg-white text-swiss-black hover:bg-swiss-surface'
                }`}
              >
                {t.label}
              </button>
            ))}

          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            className="inline-flex min-h-[38px] items-center gap-1.5 border border-swiss-black px-3 py-1.5 font-mono text-xs uppercase hover:bg-swiss-surface"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Sync</span>
          </button>
        </div>
      </div>

      {error && <AlertBanner variant="error" message={error} />}

      {tab === 'AUDIT' && (
        <div className="min-w-0 space-y-4">
          <div className="relative w-full sm:max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-swiss-muted" />
            <input
              type="search"
              value={auditSearch}
              onChange={(e) => setAuditSearch(e.target.value)}
              placeholder="Filter audit action or entity..."
              className="w-full border border-swiss-black bg-white py-2 pl-9 pr-3 text-sm"
            />
          </div>

          <div className="w-full min-w-0 overflow-x-auto border border-swiss-black">
            <table className="min-w-full divide-y divide-swiss-black text-left text-xs">
              <thead className="bg-swiss-surface font-mono uppercase">
                <tr>
                  <th className="px-3 py-2.5">Timestamp</th>
                  <th className="px-3 py-2.5">Actor</th>
                  <th className="px-3 py-2.5">Action</th>
                  <th className="px-3 py-2.5">Entity</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-swiss-line bg-white">
                {auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="px-3 py-2 font-mono text-[11px] text-swiss-muted">
                      {new Date(log.created_at).toLocaleString()}
                    </td>
                    <td className="px-3 py-2">
                      {log.actor_profile
                        ? `${log.actor_profile.full_name} (${log.actor_profile.role})`
                        : log.actor_role ?? 'System'}
                    </td>
                    <td className="px-3 py-2 font-mono font-semibold text-swiss-black">
                      {log.action}
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px]">
                      {log.entity_type}
                      {log.entity_id ? ` · ${log.entity_id.slice(0, 8)}` : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'CLAIMS' && (
        <div className="w-full min-w-0 overflow-x-auto border border-swiss-black">
          <table className="min-w-full divide-y divide-swiss-black text-left text-xs">
            <thead className="bg-swiss-surface font-mono uppercase">
              <tr>
                <th className="px-3 py-2.5">Photo</th>
                <th className="px-3 py-2.5">Claim</th>
                <th className="px-3 py-2.5">Found Item</th>
                <th className="px-3 py-2.5">Claimant</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5">Reviewer Notes / Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-swiss-line bg-white">
              {claims.map((c) => (
                <tr key={c.id}>
                  <td className="px-3 py-2">
                    <ItemImage
                      src={
                        c.found_item?.thumbnail_urls?.[0] ??
                        c.found_item?.signed_image_urls?.[0]
                      }
                      alt={c.found_item?.title ?? 'Claimed item'}
                      category={c.found_item?.category}
                      titleHint={c.found_item?.title}
                      compact
                      fit="contain"
                      zoomable
                      fullUrls={c.found_item?.signed_image_urls}
                      lightboxTitle={c.found_item?.title}
                      lightboxSubtitle={`CLAIM · ${c.claim_code}`}
                      className="h-12 w-12 border border-swiss-line bg-swiss-surface p-0.5"
                      emptyLabel="No img"
                    />
                  </td>
                  <td className="px-3 py-2 font-mono font-bold text-swiss-red">
                    {c.claim_code}
                  </td>
                  <td className="px-3 py-2">
                    {c.found_item?.reference_code} · {c.found_item?.title}
                  </td>
                  <td className="px-3 py-2">
                    {c.claimant_profile?.full_name} ({c.claimant_profile?.email})
                  </td>
                  <td className="px-3 py-2 font-mono font-bold">{c.status}</td>
                  <td className="px-3 py-2">
                    {c.rejection_reason ?? c.review_notes ?? '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'MATCHES' && (
        <div className="w-full min-w-0 overflow-x-auto border border-swiss-black">
          <table className="min-w-full divide-y divide-swiss-black text-left text-xs">
            <thead className="bg-swiss-surface font-mono uppercase">
              <tr>
                <th className="px-3 py-2.5">Photos</th>
                <th className="px-3 py-2.5">Score</th>
                <th className="px-3 py-2.5">Lost Report</th>
                <th className="px-3 py-2.5">Found Item</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5">Review Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-swiss-line bg-white">
              {matches.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3 py-6 font-mono text-swiss-muted">
                    No match candidates found in scope.
                  </td>
                </tr>
              ) : (
                matches.map((m) => (
                  <tr key={m.id}>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-1.5">
                        <ItemImage
                          src={
                            m.lost_item?.thumbnail_urls?.[0] ??
                            m.lost_item?.signed_image_urls?.[0]
                          }
                          alt={m.lost_item?.title ?? 'Lost item'}
                          category={m.lost_item?.category}
                          titleHint={m.lost_item?.title}
                          compact
                          fit="contain"
                          zoomable
                          fullUrls={m.lost_item?.signed_image_urls}
                          lightboxTitle={m.lost_item?.title}
                          lightboxSubtitle={`LOST · ${m.lost_item?.reference_code ?? ''}`}
                          className="h-10 w-10 border border-swiss-line bg-swiss-surface"
                          emptyLabel="No img"
                        />
                        <ItemImage
                          src={
                            m.found_item?.thumbnail_urls?.[0] ??
                            m.found_item?.signed_image_urls?.[0]
                          }
                          alt={m.found_item?.title ?? 'Found item'}
                          category={m.found_item?.category}
                          titleHint={m.found_item?.title}
                          compact
                          fit="contain"
                          zoomable
                          fullUrls={m.found_item?.signed_image_urls}
                          lightboxTitle={m.found_item?.title}
                          lightboxSubtitle={`FOUND · ${m.found_item?.reference_code ?? ''}`}
                          className="h-10 w-10 border border-swiss-line bg-swiss-surface"
                          emptyLabel="No img"
                        />
                      </div>
                    </td>
                    <td className="px-3 py-2 font-mono font-bold text-swiss-red">
                      {Math.round(Number(m.similarity_score) * 100)}%
                    </td>
                    <td className="px-3 py-2">
                      {m.lost_item?.reference_code} · {m.lost_item?.title}
                    </td>
                    <td className="px-3 py-2">
                      {m.found_item?.reference_code} · {m.found_item?.title}
                    </td>
                    <td className="px-3 py-2 font-mono font-bold">{m.status}</td>
                    <td className="px-3 py-2">{m.review_notes ?? '—'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'ITEMS' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-3 border border-swiss-black bg-swiss-surface p-3.5 sm:grid-cols-2 lg:grid-cols-3">
            <div className="space-y-1">
              <label
                htmlFor="admin-filter-city"
                className="block font-mono text-[10px] font-bold uppercase text-swiss-muted"
              >
                Filter by City
              </label>
              <CityCombobox
                id="admin-filter-city"
                value={cityFilter}
                onChange={(cityName) => setCityFilter(cityName)}
                placeholder="e.g., Salem, Chennai, Bengaluru"
                ariaLabel="Filter by city"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="admin-filter-area"
                className="block font-mono text-[10px] font-bold uppercase text-swiss-muted"
              >
                Filter by Area / Locality
              </label>
              <input
                id="admin-filter-area"
                type="text"
                value={areaFilter}
                onChange={(e) => setAreaFilter(e.target.value)}
                placeholder="e.g., MG Road, Library"
                className="w-full border border-swiss-black bg-white px-3 py-1.5 text-sm focus:border-swiss-red focus:outline-none"
              />
            </div>

            <div className="flex items-end">
              <button
                type="button"
                onClick={() => {
                  setCityFilter('');
                  setAreaFilter('');
                }}
                className="min-h-[36px] w-full border border-swiss-black bg-white px-3 py-1.5 font-mono text-xs uppercase hover:bg-swiss-black hover:text-white sm:w-auto"
              >
                Clear Geo Filters
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
          {(itemsMode === 'BOTH' || itemsMode === 'FOUND') && (
            <div className={`min-w-0 space-y-2 ${itemsMode === 'FOUND' ? 'xl:col-span-2' : ''}`}>
              <h3 className="font-display text-xs font-bold uppercase tracking-[0.14em]">
                Found Custody Inventory ({foundItems.length})
              </h3>
              <div className="w-full min-w-0 overflow-x-auto border border-swiss-black">
                <table className="min-w-full divide-y divide-swiss-black text-left text-xs">
                  <thead className="bg-swiss-surface font-mono uppercase">
                    <tr>
                      <th className="px-3 py-2">Photo</th>
                      <th className="px-3 py-2">Ref</th>
                      <th className="px-3 py-2">Item &amp; Found Location</th>
                      <th className="px-3 py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-swiss-line bg-white">
                    {foundItems.map((fi) => (
                      <tr key={fi.id}>
                        <td className="px-3 py-2">
                          <ItemImage
                            src={fi.thumbnail_urls?.[0] ?? fi.signed_image_urls[0]}
                            alt={fi.title}
                            category={fi.category}
                            titleHint={fi.title}
                            compact
                            fit="contain"
                            zoomable
                            fullUrls={fi.signed_image_urls}
                            lightboxTitle={fi.title}
                            lightboxSubtitle={`FOUND · ${fi.reference_code}`}
                            className="h-12 w-12 border border-swiss-line bg-swiss-surface"
                            emptyLabel="No img"
                          />
                        </td>
                        <td className="px-3 py-2 font-mono text-swiss-red">{fi.reference_code}</td>
                        <td className="px-3 py-2">
                          <p className="font-medium text-swiss-black">
                            {fi.title} ({fi.category})
                          </p>
                          <p className="font-mono text-[10px] text-swiss-muted">
                            Found: {fi.found_location}
                            {fi.city || fi.area
                              ? ` · ${[fi.area, fi.city, fi.pincode].filter(Boolean).join(', ')}`
                              : ''}
                            {typeof fi.latitude === 'number' && typeof fi.longitude === 'number'
                              ? ` (${fi.latitude.toFixed(4)}, ${fi.longitude.toFixed(4)})`
                              : ' · Coordinates unavailable'}
                          </p>
                        </td>
                        <td className="px-3 py-2 font-mono font-bold">{fi.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {(itemsMode === 'BOTH' || itemsMode === 'LOST') && (
            <div className={`min-w-0 space-y-2 ${itemsMode === 'LOST' ? 'xl:col-span-2' : ''}`}>
              <h3 className="font-display text-xs font-bold uppercase tracking-[0.14em]">
                User Lost Reports ({lostItems.length})
              </h3>
              <div className="w-full min-w-0 overflow-x-auto border border-swiss-black">
                <table className="min-w-full divide-y divide-swiss-black text-left text-xs">
                  <thead className="bg-swiss-surface font-mono uppercase">
                    <tr>
                      <th className="px-3 py-2">Photo</th>
                      <th className="px-3 py-2">Ref</th>
                      <th className="px-3 py-2">Item &amp; Last Seen Location</th>
                      <th className="px-3 py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-swiss-line bg-white">
                    {lostItems.map((li) => (
                      <tr key={li.id}>
                        <td className="px-3 py-2">
                          <ItemImage
                            src={li.thumbnail_urls?.[0] ?? li.signed_image_urls[0]}
                            alt={li.title}
                            category={li.category}
                            titleHint={li.title}
                            compact
                            fit="contain"
                            zoomable
                            fullUrls={li.signed_image_urls}
                            lightboxTitle={li.title}
                            lightboxSubtitle={`LOST · ${li.reference_code}`}
                            className="h-12 w-12 border border-swiss-line bg-swiss-surface"
                            emptyLabel="No img"
                          />
                        </td>
                        <td className="px-3 py-2 font-mono text-swiss-red">{li.reference_code}</td>
                        <td className="px-3 py-2">
                          <p className="font-medium text-swiss-black">
                            {li.title} ({li.category})
                          </p>
                          <p className="font-mono text-[10px] text-swiss-muted">
                            Lost: {li.lost_location}
                            {li.city || li.area
                              ? ` · ${[li.area, li.city, li.pincode].filter(Boolean).join(', ')}`
                              : ''}
                            {typeof li.latitude === 'number' && typeof li.longitude === 'number'
                              ? ` (${li.latitude.toFixed(4)}, ${li.longitude.toFixed(4)})`
                              : ' · Coordinates unavailable'}
                          </p>
                        </td>
                        <td className="px-3 py-2 font-mono font-bold">{li.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
          </div>
        </div>
      )}

      {tab === 'HANDOVERS' && (
        <div className="min-w-0 space-y-5">
          <div className="flex flex-wrap items-center gap-2.5 border border-swiss-black bg-swiss-surface p-4 sm:gap-3">
            <FileSpreadsheet className="h-4 w-4 shrink-0 text-swiss-red" />
            <span className="font-display text-xs font-bold uppercase tracking-wider">
              Export CSV Reports:
            </span>
            {(
              [
                ['found_items', 'Found Items'],
                ['lost_items', 'Lost Items'],
                ['claims', 'Claims'],
                ['handovers', 'Handovers'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                disabled={exporting === key}
                onClick={() => void handleExport(key)}
                className="inline-flex min-h-[38px] items-center gap-1.5 border border-swiss-black bg-white px-3 py-1.5 font-mono text-xs uppercase hover:bg-swiss-black hover:text-white disabled:opacity-60"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{exporting === key ? 'Exporting...' : label}</span>
              </button>
            ))}
          </div>

          <div className="w-full min-w-0 overflow-x-auto border border-swiss-black">
            <table className="min-w-full divide-y divide-swiss-black text-left text-xs">
              <thead className="bg-swiss-surface font-mono uppercase">
                <tr>
                  <th className="px-3 py-2.5">Photo</th>
                  <th className="px-3 py-2.5">Found Item</th>
                  <th className="px-3 py-2.5">Claim</th>
                  <th className="px-3 py-2.5">Recipient</th>
                  <th className="px-3 py-2.5">Staff</th>
                  <th className="px-3 py-2.5">Method</th>
                  <th className="px-3 py-2.5">Completed At</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-swiss-line bg-white">
                {handovers.map((h) => (
                  <tr key={h.id}>
                    <td className="px-3 py-2">
                      <ItemImage
                        src={
                          h.found_item?.thumbnail_urls?.[0] ??
                          h.found_item?.signed_image_urls?.[0]
                        }
                        alt={h.found_item?.title ?? 'Handover item'}
                        category={h.found_item?.category}
                        titleHint={h.found_item?.title}
                        compact
                        fit="contain"
                        zoomable
                        fullUrls={h.found_item?.signed_image_urls}
                        lightboxTitle={h.found_item?.title}
                        lightboxSubtitle={`HANDOVER · ${h.found_item?.reference_code ?? ''}`}
                        className="h-12 w-12 border border-swiss-line bg-swiss-surface p-0.5"
                        emptyLabel="No img"
                      />
                    </td>
                    <td className="px-3 py-2 font-mono">{h.found_item?.reference_code}</td>
                    <td className="px-3 py-2 font-mono text-swiss-red">{h.claim?.claim_code}</td>
                    <td className="px-3 py-2">{h.recipient_profile?.email}</td>
                    <td className="px-3 py-2">{h.staff_profile?.full_name}</td>
                    <td className="px-3 py-2 font-mono">{h.verification_method}</td>
                    <td className="px-3 py-2 font-mono">
                      {new Date(h.handed_over_at).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
