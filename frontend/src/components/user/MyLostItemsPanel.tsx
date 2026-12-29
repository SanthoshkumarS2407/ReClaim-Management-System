import { useCallback, useEffect, useState } from 'react';
import {
  Ban,
  ChevronDown,
  ChevronUp,
  Clock,
  Crosshair,
  Loader2,
  MapPin,
  RefreshCw,
  Search,
  Tag,
} from 'lucide-react';
import { extractApiErrorMessage } from '../../lib/api';
import { cancelLostItemReport, fetchMyLostItems } from '../../lib/lostItemsApi';
import {
  LOST_ITEM_CATEGORIES,
  LOST_ITEM_STATUSES,
  LostItemRecord,
  LostItemStatus,
} from '../../types/lostItems';
import { CityCombobox } from '../map/CityCombobox';
import { AlertBanner } from '../ui/AlertBanner';
import { ImageLightboxModal } from '../ui/ImageLightboxModal';
import { ItemImage } from '../ui/ItemImage';

interface MyLostItemsPanelProps {
  refreshSignal: number;
}

const STATUS_BADGE_CLASS: Record<LostItemStatus, string> = {
  OPEN: 'border-swiss-black bg-white text-swiss-black',
  MATCHED: 'border-swiss-red bg-swiss-red text-white',
  RECOVERED: 'border-swiss-black bg-swiss-black text-white',
  CLOSED: 'border-swiss-line bg-swiss-surface text-swiss-muted',
  CANCELLED: 'border-swiss-line bg-swiss-surface text-swiss-muted',
};

const STATUS_STEP_LABEL: Record<LostItemStatus, string> = {
  OPEN: 'Active Search — Waiting for Custody Match',
  MATCHED: 'Potential Match Identified — Staff Review / Claim Next',
  RECOVERED: 'Item Recovered & Returned',
  CLOSED: 'Report Closed',
  CANCELLED: 'Cancelled by Reporter',
};

const STATUS_PROGRESS_PERCENT: Record<LostItemStatus, number> = {
  OPEN: 34,
  MATCHED: 68,
  RECOVERED: 100,
  CLOSED: 100,
  CANCELLED: 100,
};

export function MyLostItemsPanel({ refreshSignal }: MyLostItemsPanelProps) {
  const [items, setItems] = useState<LostItemRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | LostItemStatus>('ALL');
  const [cityFilter, setCityFilter] = useState('');
  const [areaFilter, setAreaFilter] = useState('');
  const [gpsCoords, setGpsCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [locatingGps, setLocatingGps] = useState(false);
  const [radiusKm, setRadiusKm] = useState<number | null>(null);
  const [customRadius, setCustomRadius] = useState('');

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [previewItem, setPreviewItem] = useState<LostItemRecord | null>(null);

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchMyLostItems({
        search,
        category: categoryFilter,
        status: statusFilter,
        city: cityFilter,
        area: areaFilter,
        lat: gpsCoords?.lat ?? null,
        lng: gpsCoords?.lng ?? null,
        radiusKm,
      });
      setItems(data);
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to load your lost item reports.'));
    } finally {
      setLoading(false);
    }
  }, [areaFilter, categoryFilter, cityFilter, gpsCoords, radiusKm, search, statusFilter]);

  useEffect(() => {
    let active = true;
    const runFetch = async () => {
      try {
        const data = await fetchMyLostItems({
          search,
          category: categoryFilter,
          status: statusFilter,
          city: cityFilter,
          area: areaFilter,
          lat: gpsCoords?.lat ?? null,
          lng: gpsCoords?.lng ?? null,
          radiusKm,
        });
        if (active) {
          setItems(data);
          setError(null);
        }
      } catch (err) {
        if (active) {
          setError(extractApiErrorMessage(err, 'Failed to load your lost item reports.'));
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    void runFetch();
    return () => {
      active = false;
    };
  }, [areaFilter, categoryFilter, cityFilter, gpsCoords, radiusKm, refreshSignal, search, statusFilter]);

  const handleUseGps = () => {
    if (!('geolocation' in navigator)) {
      setError('Browser GPS unavailable. Filter reports by City or Area.');
      return;
    }
    setLocatingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsCoords({
          lat: Math.round(pos.coords.latitude * 1_000_000) / 1_000_000,
          lng: Math.round(pos.coords.longitude * 1_000_000) / 1_000_000,
        });
        if (radiusKm === null) {
          setRadiusKm(10);
          setCustomRadius('10');
        }
        setLocatingGps(false);
      },
      () => {
        setLocatingGps(false);
        setError('GPS permission denied. Select a City or Area filter manually.');
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const handleConfirmCancel = async (item: LostItemRecord) => {
    setError(null);
    setActionMessage(null);
    setCancellingId(item.id);

    try {
      const updated = await cancelLostItemReport(item.id);
      setItems((prev) => prev.map((row) => (row.id === updated.id ? updated : row)));
      setConfirmCancelId(null);
      setActionMessage(`Report ${updated.reference_code} has been marked as CANCELLED.`);
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Unable to cancel lost item report.'));
    } finally {
      setCancellingId(null);
    }
  };

  const openCount = items.filter((i) => i.status === 'OPEN').length;
  const matchedCount = items.filter((i) => i.status === 'MATCHED').length;
  const recoveredCount = items.filter((i) => i.status === 'RECOVERED').length;

  return (
    <section className="min-w-0 space-y-6 border border-swiss-black bg-white p-4 sm:p-6">
      <div className="flex flex-col gap-4 border-b border-swiss-line pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-sm font-bold uppercase tracking-[0.14em] text-swiss-black">
            My Lost Items
          </h2>
          <p className="mt-0.5 font-mono text-[11px] text-swiss-muted">
            Personal reports saved in public.lost_items ({items.length}{' '}
            {items.length === 1 ? 'report' : 'reports'})
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadReports()}
          disabled={loading}
          className="inline-flex min-h-[40px] w-full items-center justify-center gap-2 border border-swiss-black px-3.5 py-2 font-display text-xs font-semibold uppercase tracking-[0.12em] text-swiss-black hover:bg-swiss-surface disabled:opacity-60 sm:w-auto"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <div className="border border-swiss-line bg-swiss-surface p-3">
          <p className="font-mono text-[10px] uppercase tracking-wider text-swiss-muted">
            Total Shown
          </p>
          <p className="mt-1 font-display text-xl font-bold text-swiss-black">
            {items.length}
          </p>
        </div>
        <div className="border border-swiss-line bg-swiss-surface p-3">
          <p className="font-mono text-[10px] uppercase tracking-wider text-swiss-muted">
            Open
          </p>
          <p className="mt-1 font-display text-xl font-bold text-swiss-black">
            {openCount}
          </p>
        </div>
        <div className="border border-swiss-line bg-swiss-surface p-3">
          <p className="font-mono text-[10px] uppercase tracking-wider text-swiss-muted">
            Matched
          </p>
          <p className="mt-1 font-display text-xl font-bold text-swiss-red">
            {matchedCount}
          </p>
        </div>
        <div className="border border-swiss-line bg-swiss-surface p-3">
          <p className="font-mono text-[10px] uppercase tracking-wider text-swiss-muted">
            Recovered
          </p>
          <p className="mt-1 font-display text-xl font-bold text-swiss-black">
            {recoveredCount}
          </p>
        </div>
      </div>

      {error && <AlertBanner variant="error" message={error} />}
      {actionMessage && <AlertBanner variant="success" message={actionMessage} />}

      <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
        <div className="relative md:col-span-6">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-swiss-muted" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search reference code, item name, brand, location..."
            aria-label="Search my lost reports"
            className="w-full border border-swiss-black bg-white py-2 pl-9 pr-3 text-sm focus:border-swiss-red focus:outline-none"
          />
        </div>

        <div className="md:col-span-3">
          <select
            aria-label="Filter reports by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="w-full border border-swiss-black bg-white px-3 py-2 text-sm focus:border-swiss-red focus:outline-none"
          >
            <option value="ALL">All Categories</option>
            {LOST_ITEM_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-3">
          <select
            aria-label="Filter reports by status"
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as 'ALL' | LostItemStatus)
            }
            className="w-full border border-swiss-black bg-white px-3 py-2 text-sm focus:border-swiss-red focus:outline-none"
          >
            <option value="ALL">All Statuses</option>
            {LOST_ITEM_STATUSES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-4">
          <CityCombobox
            value={cityFilter}
            onChange={(cityName, preset) => {
              setCityFilter(cityName);
              if (preset && !gpsCoords && radiusKm === null) {
                setGpsCoords({ lat: preset.lat, lng: preset.lng });
              }
            }}
            placeholder="Filter by city (Salem, Chennai...)"
            ariaLabel="Filter reports by city"
          />
        </div>

        <div className="md:col-span-4">
          <input
            type="text"
            value={areaFilter}
            onChange={(e) => setAreaFilter(e.target.value)}
            placeholder="Filter by area / landmark..."
            aria-label="Filter reports by area"
            className="w-full border border-swiss-black bg-white px-3 py-2 text-sm focus:border-swiss-red focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5 md:col-span-4">
          <button
            type="button"
            disabled={locatingGps}
            onClick={handleUseGps}
            className="inline-flex min-h-[38px] items-center gap-1 border border-swiss-black bg-white px-2.5 py-1 font-mono text-[11px] uppercase hover:bg-swiss-black hover:text-white disabled:opacity-60"
          >
            {locatingGps ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Crosshair className="h-3.5 w-3.5 text-swiss-red" />
            )}
            <span>{gpsCoords ? 'GPS Active' : 'Near GPS'}</span>
          </button>

          {[null, 5, 10, 25].map((km) => (
            <button
              key={km === null ? 'ALL' : km}
              type="button"
              onClick={() => {
                setRadiusKm(km);
                setCustomRadius(km === null ? '' : String(km));
              }}
              className={`min-h-[38px] border px-2 py-1 font-mono text-[11px] ${
                radiusKm === km
                  ? 'border-swiss-red bg-swiss-red text-white'
                  : 'border-swiss-black bg-white text-swiss-black'
              }`}
            >
              {km === null ? 'Any' : `${km}km`}
            </button>
          ))}

          <input
            type="number"
            min={0.5}
            max={500}
            step={0.5}
            value={customRadius}
            onChange={(e) => {
              setCustomRadius(e.target.value);
              const val = Number(e.target.value);
              if (Number.isFinite(val) && val >= 0.5 && val <= 500) {
                setRadiusKm(val);
              } else if (e.target.value === '') {
                setRadiusKm(null);
              }
            }}
            placeholder="km"
            aria-label="Custom lost report distance filter km"
            className="w-16 border border-swiss-black bg-white px-2 py-1.5 font-mono text-xs"
          />
        </div>
      </div>

      {loading ? (
        <div className="border border-swiss-line bg-swiss-surface p-6 font-mono text-xs text-swiss-muted">
          Loading your lost item reports from Supabase...
        </div>
      ) : items.length === 0 ? (
        <div className="border border-swiss-line bg-swiss-surface p-6 font-mono text-xs text-swiss-muted">
          No lost item reports found. Submit a report above whenever you need help recovering a missing item.
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((item) => {
            const signedPhoto = item.thumbnail_urls?.[0] ?? item.signed_image_urls[0];
            const isExpanded = expandedId === item.id;
            const canCancel = item.status === 'OPEN' || item.status === 'MATCHED';
            const isCancelled = item.status === 'CANCELLED' || item.status === 'CLOSED';

            return (
              <article
                key={item.id}
                className="min-w-0 border border-swiss-black bg-white p-4 transition-colors sm:p-5"
              >
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="flex min-w-0 items-start gap-3 sm:gap-4">
                    {signedPhoto ? (
                      <button
                        type="button"
                        onClick={() => setPreviewItem(item)}
                        className="group h-16 w-16 shrink-0 overflow-hidden border border-swiss-black focus:outline-none"
                        title="View reference photo"
                      >
                        <ItemImage
                          src={signedPhoto}
                          alt={item.title}
                          category={item.category}
                          titleHint={item.title}
                          compact
                          fit="contain"
                          className="h-full w-full bg-swiss-surface p-0.5 transition-transform group-hover:scale-105"
                        />
                      </button>
                    ) : (
                      <ItemImage
                        src={null}
                        alt={item.title}
                        category={item.category}
                        titleHint={item.title}
                        compact
                        zoomable
                        lightboxTitle={item.title}
                        lightboxSubtitle={`LOST · ${item.reference_code}`}
                        className="h-16 w-16 shrink-0 border border-swiss-line bg-swiss-surface"
                        emptyLabel="No img"
                      />
                    )}

                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold tracking-wider text-swiss-red">
                          {item.reference_code}
                        </span>
                        <span
                          className={`border px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${STATUS_BADGE_CLASS[item.status]}`}
                        >
                          {item.status}
                        </span>
                      </div>

                      <h3 className="font-display text-base font-bold text-swiss-black">
                        {item.title}
                      </h3>

                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-swiss-muted">
                        <span className="inline-flex items-center gap-1">
                          <Tag className="h-3.5 w-3.5" />
                          {item.category}
                          {item.brand ? ` · ${item.brand}` : ''}
                          {item.color ? ` · ${item.color}` : ''}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5" />
                          {item.lost_location}
                          {(item.city || item.area)
                            ? ` · ${[item.landmark, item.area, item.city, item.state].filter(Boolean).join(', ')}`
                            : ''}
                        </span>
                        {typeof item.distanceKm === 'number' && (
                          <span className="inline-flex items-center font-mono text-[11px] font-bold text-swiss-red">
                            {item.distanceKm} km away
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1 font-mono text-[11px]">
                          <Clock className="h-3.5 w-3.5" />
                          Lost: {new Date(item.lost_at).toLocaleString()}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 md:shrink-0">
                    <div className="text-left md:mr-2 md:text-right">
                      <p className="font-mono text-[10px] uppercase tracking-wider text-swiss-muted">
                        Submitted
                      </p>
                      <p className="font-mono text-xs text-swiss-black">
                        {new Date(item.created_at).toLocaleDateString()}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setExpandedId((prev) => (prev === item.id ? null : item.id))
                      }
                      className="inline-flex items-center gap-1 border border-swiss-black px-3 py-1.5 font-display text-[11px] font-semibold uppercase tracking-wider text-swiss-black hover:bg-swiss-surface"
                    >
                      <span>{isExpanded ? 'Hide Details' : 'Track Details'}</span>
                      {isExpanded ? (
                        <ChevronUp className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" />
                      )}
                    </button>

                    {canCancel && confirmCancelId !== item.id && (
                      <button
                        type="button"
                        onClick={() => setConfirmCancelId(item.id)}
                        className="inline-flex items-center gap-1 border border-swiss-red px-3 py-1.5 font-display text-[11px] font-semibold uppercase tracking-wider text-swiss-red hover:bg-swiss-red hover:text-white"
                      >
                        <Ban className="h-3.5 w-3.5" />
                        <span>Cancel</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="mt-4 space-y-1.5">
                  <div className="flex flex-col gap-1 font-mono text-[11px] sm:flex-row sm:items-center sm:justify-between">
                    <span className="text-swiss-ink">{STATUS_STEP_LABEL[item.status]}</span>
                    <span className="text-swiss-muted">
                      Updated {new Date(item.updated_at).toLocaleString()}
                    </span>
                  </div>
                  <div className="h-1.5 w-full bg-swiss-surface">
                    <div
                      className={`h-full transition-all ${
                        isCancelled
                          ? 'bg-swiss-muted'
                          : item.status === 'MATCHED'
                            ? 'bg-swiss-red'
                            : 'bg-swiss-black'
                      }`}
                      style={{ width: `${STATUS_PROGRESS_PERCENT[item.status]}%` }}
                    />
                  </div>
                </div>

                {confirmCancelId === item.id && (
                  <div className="mt-4 flex flex-col gap-3 border border-swiss-red bg-swiss-surface p-3 sm:flex-row sm:items-center sm:justify-between">
                    <p className="font-mono text-xs text-swiss-black">
                      Confirm cancelling report <strong>{item.reference_code}</strong>? This stops matching for this report.
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={cancellingId === item.id}
                        onClick={() => void handleConfirmCancel(item)}
                        className="bg-swiss-red px-3 py-1.5 font-display text-[11px] font-semibold uppercase tracking-wider text-white hover:bg-swiss-red-dark disabled:opacity-60"
                      >
                        {cancellingId === item.id ? 'Cancelling...' : 'Confirm Cancel'}
                      </button>
                      <button
                        type="button"
                        disabled={cancellingId === item.id}
                        onClick={() => setConfirmCancelId(null)}
                        className="border border-swiss-black bg-white px-3 py-1.5 font-display text-[11px] font-semibold uppercase tracking-wider text-swiss-black hover:bg-swiss-surface"
                      >
                        Keep Open
                      </button>
                    </div>
                  </div>
                )}

                {isExpanded && (
                  <div className="mt-4 grid grid-cols-1 gap-4 border-t border-swiss-line pt-4 text-xs sm:grid-cols-2">
                    <div>
                      <p className="font-mono text-[10px] uppercase tracking-wider text-swiss-muted">
                        Detailed Description
                      </p>
                      <p className="mt-1 whitespace-pre-wrap text-swiss-ink">
                        {item.description}
                      </p>
                    </div>

                    <div className="space-y-3">
                      <div>
                        <p className="font-mono text-[10px] uppercase tracking-wider text-swiss-muted">
                          Additional Identifying Details
                        </p>
                        <p className="mt-1 whitespace-pre-wrap text-swiss-ink">
                          {item.distinctive_features || 'None recorded'}
                        </p>
                      </div>
                      <div className="font-mono text-[11px] text-swiss-muted">
                        Submitted on {new Date(item.created_at).toLocaleString()}
                      </div>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      <ImageLightboxModal
        isOpen={Boolean(previewItem && previewItem.signed_image_urls.length > 0)}
        images={previewItem?.signed_image_urls ?? []}
        title={previewItem?.title ?? 'Reference Photo'}
        subtitle={previewItem ? `${previewItem.reference_code} · ${previewItem.category}` : undefined}
        onClose={() => setPreviewItem(null)}
      />
    </section>
  );
}
