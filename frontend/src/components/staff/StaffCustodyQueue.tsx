import { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Package, RefreshCw, Search } from 'lucide-react';
import { extractApiErrorMessage } from '../../lib/api';
import {
  fetchFoundItemsPaginated,
  fetchStorageLocations,
  updateFoundItem,
} from '../../lib/foundItemsApi';
import {
  FOUND_ITEM_CATEGORIES,
  FOUND_ITEM_STATUSES,
  FoundItemRecord,
  FoundItemStatus,
  StorageLocation,
} from '../../types/foundItems';
import { PaginationMeta } from '../../types/operations';
import { CityCombobox } from '../map/CityCombobox';
import { AlertBanner } from '../ui/AlertBanner';
import { ImageLightboxModal } from '../ui/ImageLightboxModal';
import { ItemImage } from '../ui/ItemImage';

interface StaffCustodyQueueProps {
  refreshSignal: number;
}

const STATUS_BADGE_STYLE: Record<FoundItemStatus, string> = {
  AVAILABLE: 'border-swiss-black bg-white text-swiss-black',
  MATCHED: 'border-swiss-red bg-white text-swiss-red',
  CLAIMED: 'border-swiss-black bg-swiss-surface text-swiss-black',
  RETURNED: 'border-swiss-black bg-swiss-black text-white',
  DISPOSED: 'border-swiss-line bg-swiss-surface text-swiss-muted',
  ARCHIVED: 'border-swiss-line bg-swiss-surface text-swiss-muted',
};

export function StaffCustodyQueue({ refreshSignal }: StaffCustodyQueueProps) {
  const [items, setItems] = useState<FoundItemRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | FoundItemStatus>('ALL');
  const [cityFilter, setCityFilter] = useState('');
  const [areaFilter, setAreaFilter] = useState('');
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    limit: 15,
    total: 0,
    totalPages: 1,
  });
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [previewItem, setPreviewItem] = useState<FoundItemRecord | null>(null);
  const [storageLocations, setStorageLocations] = useState<StorageLocation[]>([]);

  const loadQueue = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [res, locs] = await Promise.all([
        fetchFoundItemsPaginated({
          search,
          category: categoryFilter,
          status: statusFilter,
          city: cityFilter,
          area: areaFilter,
          page,
          limit: 15,
        }),
        fetchStorageLocations(false),
      ]);
      setItems(res.items);
      setPagination(res.pagination);
      setStorageLocations(locs);
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to load Staff Custody Queue.'));
    } finally {
      setLoading(false);
    }
  }, [areaFilter, categoryFilter, cityFilter, page, search, statusFilter]);

  useEffect(() => {
    let active = true;
    const runFetch = async () => {
      try {
        const [res, locs] = await Promise.all([
          fetchFoundItemsPaginated({
            search,
            category: categoryFilter,
            status: statusFilter,
            city: cityFilter,
            area: areaFilter,
            page,
            limit: 15,
          }),
          fetchStorageLocations(false),
        ]);
        if (active) {
          setItems(res.items);
          setPagination(res.pagination);
          setStorageLocations(locs);
          setError(null);
        }
      } catch (err) {
        if (active) {
          setError(extractApiErrorMessage(err, 'Failed to load Staff Custody Queue.'));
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
  }, [areaFilter, categoryFilter, cityFilter, page, refreshSignal, search, statusFilter]);

  const handleStatusChange = async (item: FoundItemRecord, nextStatus: FoundItemStatus) => {
    setStatusMessage(null);
    setError(null);
    setUpdatingId(item.id);

    try {
      const updated = await updateFoundItem(item.id, { status: nextStatus });
      setItems((prev) => prev.map((row) => (row.id === updated.id ? updated : row)));
      setStatusMessage(
        `Updated ${updated.reference_code} status to ${updated.status}.`,
      );
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to update item status.'));
    } finally {
      setUpdatingId(null);
    }
  };

  const handleStorageChange = async (item: FoundItemRecord, nextStorageId: string) => {
    setStatusMessage(null);
    setError(null);
    setUpdatingId(item.id);

    try {
      const updated = await updateFoundItem(item.id, {
        storageLocationId: nextStorageId || null,
      });
      setItems((prev) => prev.map((row) => (row.id === updated.id ? updated : row)));
      setStatusMessage(
        `Updated storage vault for ${updated.reference_code}.`,
      );
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to update storage vault assignment.'));
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <section className="min-w-0 space-y-6 border border-swiss-black bg-white p-4 sm:p-6">
      <div className="flex flex-col gap-4 border-b border-swiss-line pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <Package className="h-4 w-4 shrink-0 text-swiss-red" />
          <div className="min-w-0">
            <h2 className="font-display text-sm font-bold uppercase tracking-[0.14em]">
              Staff Custody Queue
            </h2>
            <p className="font-mono text-[11px] text-swiss-muted">
              Live records from public.found_items ({pagination.total}{' '}
              {pagination.total === 1 ? 'item' : 'items'})
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void loadQueue()}
          disabled={loading}
          className="inline-flex min-h-[40px] w-full items-center justify-center gap-2 border border-swiss-black px-3.5 py-2 font-display text-xs font-semibold uppercase tracking-[0.12em] text-swiss-black hover:bg-swiss-surface disabled:opacity-60 sm:w-auto"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Queue</span>
        </button>
      </div>

      {error && <AlertBanner variant="error" message={error} />}
      {statusMessage && <AlertBanner variant="success" message={statusMessage} />}

      <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
        <div className="relative md:col-span-6">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-swiss-muted" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search reference code, title, location, color, marks..."
            aria-label="Search found items"
            className="w-full border border-swiss-black bg-white py-2 pl-9 pr-3 text-sm focus:border-swiss-red focus:outline-none"
          />
        </div>

        <div className="md:col-span-3">
          <select
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="w-full border border-swiss-black bg-white px-3 py-2 text-sm focus:border-swiss-red focus:outline-none"
          >
            <option value="ALL">All Categories</option>
            {FOUND_ITEM_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-3">
          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as 'ALL' | FoundItemStatus)
            }
            className="w-full border border-swiss-black bg-white px-3 py-2 text-sm focus:border-swiss-red focus:outline-none"
          >
            <option value="ALL">All Statuses</option>
            {FOUND_ITEM_STATUSES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-6">
          <CityCombobox
            value={cityFilter}
            onChange={(cityName) => {
              setCityFilter(cityName);
              setPage(1);
            }}
            placeholder="Filter custody items by city (Salem, Chennai...)"
            ariaLabel="Filter custody items by city"
          />
        </div>

        <div className="md:col-span-6">
          <input
            type="text"
            value={areaFilter}
            onChange={(e) => {
              setAreaFilter(e.target.value);
              setPage(1);
            }}
            placeholder="Filter by area / landmark..."
            aria-label="Filter custody items by area"
            className="w-full border border-swiss-black bg-white px-3 py-2 text-sm focus:border-swiss-red focus:outline-none"
          />
        </div>
      </div>

      {/* Mobile card list for Custody Queue */}
      <div className="space-y-3 md:hidden">
        {loading ? (
          <p className="border border-swiss-line bg-swiss-surface p-4 font-mono text-xs text-swiss-muted">
            Loading custody queue from Supabase...
          </p>
        ) : items.length === 0 ? (
          <p className="border border-swiss-line bg-swiss-surface p-4 font-mono text-xs text-swiss-muted">
            No found items match the current filters.
          </p>
        ) : (
          items.map((item) => {
            const signedThumb =
              item.thumbnail_urls?.[0] ?? item.signed_image_urls[0];
            const isUpdating = updatingId === item.id;

            return (
              <article
                key={item.id}
                className="space-y-3 border border-swiss-black bg-swiss-surface p-4 text-xs"
              >
                <div className="flex items-start gap-3">
                  {signedThumb ? (
                    <button
                      type="button"
                      onClick={() => setPreviewItem(item)}
                      className="h-16 w-16 shrink-0 overflow-hidden border border-swiss-black"
                      title="Inspect item photo"
                    >
                      <ItemImage
                        src={signedThumb}
                        alt={item.title}
                        category={item.category}
                        titleHint={item.title}
                        compact
                        fit="contain"
                        className="h-full w-full bg-white p-0.5"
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
                      lightboxSubtitle={`${item.reference_code} · ${item.category}`}
                      className="h-16 w-16 shrink-0 border border-swiss-line bg-white"
                      emptyLabel="No img"
                    />
                  )}
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="font-mono text-[11px] font-bold text-swiss-red">
                        {item.reference_code}
                      </span>
                      <span
                        className={`border px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${STATUS_BADGE_STYLE[item.status]}`}
                      >
                        {item.status}
                      </span>
                    </div>
                    <p className="font-display text-sm font-bold text-swiss-black">
                      {item.title}
                    </p>
                    <p className="font-mono text-[11px] uppercase text-swiss-muted">
                      {item.category}
                      {item.color ? ` · ${item.color}` : ''}
                    </p>
                  </div>
                </div>

                <p className="text-swiss-ink">{item.description}</p>
                {item.distinctive_features && (
                  <p className="font-mono text-[11px] text-swiss-muted">
                    Marks: {item.distinctive_features}
                  </p>
                )}

                <div className="space-y-1 border-t border-swiss-line pt-2 font-mono text-[11px] text-swiss-muted">
                  <p className="text-swiss-black">Found at: {item.found_location}</p>
                  {(item.city || item.area || item.landmark) && (
                    <p>
                      {[item.landmark, item.area, item.city, item.state, item.pincode]
                        .filter(Boolean)
                        .join(', ')}
                    </p>
                  )}
                  <p>{new Date(item.found_at).toLocaleString()}</p>
                  <p className="text-swiss-ink">
                    Storage:{' '}
                    {item.storage_location
                      ? `${item.storage_location.code} (${item.storage_location.name})`
                      : 'Unassigned'}
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <select
                    aria-label={`Mobile status for ${item.reference_code}`}
                    value={item.status}
                    disabled={isUpdating}
                    onChange={(e) =>
                      void handleStatusChange(item, e.target.value as FoundItemStatus)
                    }
                    className="min-h-[40px] w-full border border-swiss-black bg-white px-3 py-1.5 font-mono text-xs disabled:opacity-60"
                  >
                    {FOUND_ITEM_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>

                  {storageLocations.length > 0 && (
                    <select
                      aria-label={`Mobile storage vault for ${item.reference_code}`}
                      value={item.storage_location_id ?? ''}
                      disabled={isUpdating}
                      onChange={(e) => void handleStorageChange(item, e.target.value)}
                      className="min-h-[40px] w-full border border-swiss-black bg-white px-3 py-1.5 font-mono text-xs disabled:opacity-60"
                    >
                      <option value="">Unassigned Storage</option>
                      {storageLocations.map((loc) => (
                        <option key={loc.id} value={loc.id}>
                          {loc.code} — {loc.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </article>
            );
          })
        )}
      </div>

      {/* Desktop/Tablet table view */}
      <div className="hidden w-full min-w-0 overflow-x-auto border border-swiss-black md:block">
        <table className="min-w-full divide-y divide-swiss-black text-left text-sm">
          <thead className="bg-swiss-surface font-mono text-[11px] uppercase tracking-wider text-swiss-black">
            <tr>
              <th className="px-4 py-3">Photo</th>
              <th className="px-4 py-3">Item &amp; Reference</th>
              <th className="px-4 py-3">Details &amp; Marks</th>
              <th className="px-4 py-3">Found &amp; Storage</th>
              <th className="px-4 py-3">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-swiss-line bg-white align-top">
            {loading ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 font-mono text-xs text-swiss-muted">
                  Loading custody queue from Supabase...
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 font-mono text-xs text-swiss-muted">
                  No found items match the current filters.
                </td>
              </tr>
            ) : (
              items.map((item) => {
                const signedThumb =
                  item.thumbnail_urls?.[0] ?? item.signed_image_urls[0];
                const isUpdating = updatingId === item.id;

                return (
                  <tr key={item.id}>
                    <td className="px-4 py-3">
                      {signedThumb ? (
                        <button
                          type="button"
                          onClick={() => setPreviewItem(item)}
                          className="group block h-14 w-14 overflow-hidden border border-swiss-black focus:outline-none"
                          title="Inspect item photo"
                        >
                          <ItemImage
                            src={signedThumb}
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
                          lightboxSubtitle={`${item.reference_code} · ${item.category}`}
                          className="h-14 w-14 border border-swiss-line bg-swiss-surface"
                          emptyLabel="No img"
                        />
                      )}
                    </td>

                    <td className="px-4 py-3">
                      <p className="font-mono text-[11px] font-bold tracking-wider text-swiss-red">
                        {item.reference_code}
                      </p>
                      <p className="mt-0.5 font-medium text-swiss-black">{item.title}</p>
                      <p className="mt-1 font-mono text-[11px] uppercase text-swiss-muted">
                        {item.category}
                        {item.color ? ` · ${item.color}` : ''}
                      </p>
                    </td>

                    <td className="max-w-xs px-4 py-3 text-xs text-swiss-ink">
                      <p className="line-clamp-2">{item.description}</p>
                      {item.distinctive_features && (
                        <p className="mt-1.5 font-mono text-[11px] text-swiss-muted">
                          Marks: {item.distinctive_features}
                        </p>
                      )}
                    </td>

                    <td className="px-4 py-3 text-xs">
                      <p className="font-medium text-swiss-black">{item.found_location}</p>
                      {(item.city || item.area || item.landmark) && (
                        <p className="font-mono text-[10px] text-swiss-muted">
                          {[item.landmark, item.area, item.city, item.state, item.pincode]
                            .filter(Boolean)
                            .join(', ')}
                        </p>
                      )}
                      <p className="font-mono text-[11px] text-swiss-muted">
                        {new Date(item.found_at).toLocaleString()}
                      </p>
                      <p className="mt-1.5 font-mono text-[11px] text-swiss-ink">
                        Storage:{' '}
                        {item.storage_location
                          ? `${item.storage_location.code} (${item.storage_location.name})`
                          : 'Unassigned'}
                      </p>
                    </td>

                    <td className="px-4 py-3">
                      <div className="space-y-2">
                        <span
                          className={`inline-block border px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${STATUS_BADGE_STYLE[item.status]}`}
                        >
                          {item.status}
                        </span>
                        <select
                          aria-label={`Status for ${item.reference_code}`}
                          value={item.status}
                          disabled={isUpdating}
                          onChange={(e) =>
                            void handleStatusChange(
                              item,
                              e.target.value as FoundItemStatus,
                            )
                          }
                          className="block w-full border border-swiss-black bg-white px-2 py-1 font-mono text-xs disabled:opacity-60"
                        >
                          {FOUND_ITEM_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                        {storageLocations.length > 0 && (
                          <select
                            aria-label={`Storage vault for ${item.reference_code}`}
                            value={item.storage_location_id ?? ''}
                            disabled={isUpdating}
                            onChange={(e) => void handleStorageChange(item, e.target.value)}
                            className="block w-full border border-swiss-line bg-swiss-surface px-2 py-1 font-mono text-[11px] disabled:opacity-60"
                          >
                            <option value="">Unassigned Storage</option>
                            {storageLocations.map((loc) => (
                              <option key={loc.id} value={loc.id}>
                                Vault: {loc.code}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {pagination.totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <p className="font-mono text-xs text-swiss-muted">
            Page {pagination.page} of {pagination.totalPages} ({pagination.total} records)
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={pagination.page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex min-h-[38px] items-center gap-1 border border-swiss-black px-3 py-1 font-mono text-xs uppercase disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              <span>Prev</span>
            </button>
            <button
              type="button"
              disabled={pagination.page >= pagination.totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="inline-flex min-h-[38px] items-center gap-1 border border-swiss-black px-3 py-1 font-mono text-xs uppercase disabled:opacity-40"
            >
              <span>Next</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      <ImageLightboxModal
        isOpen={Boolean(previewItem && previewItem.signed_image_urls.length > 0)}
        images={previewItem?.signed_image_urls ?? []}
        title={previewItem?.title ?? 'Custody Item Photo'}
        subtitle={previewItem ? `${previewItem.reference_code} · ${previewItem.category}` : undefined}
        onClose={() => setPreviewItem(null)}
      />
    </section>
  );
}
