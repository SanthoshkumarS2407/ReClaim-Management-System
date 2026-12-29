import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Eye,
  Loader2,
  MapPin,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/useAuth';
import { extractApiErrorMessage } from '../../lib/api';
import { searchFoundCatalog } from '../../lib/foundItemsApi';
import { fetchMyLostItems } from '../../lib/lostItemsApi';
import { submitOwnershipClaim } from '../../lib/operationsApi';
import { createClientRequestId } from '../../lib/uploadHelpers';
import { FOUND_ITEM_CATEGORIES, FoundItemStatus } from '../../types/foundItems';
import { LostItemRecord } from '../../types/lostItems';
import { FoundCatalogItem, PaginationMeta } from '../../types/operations';
import { CityCombobox } from '../map/CityCombobox';
import { AlertBanner } from '../ui/AlertBanner';
import { ImageLightboxModal } from '../ui/ImageLightboxModal';
import { ItemImage } from '../ui/ItemImage';
import { MultiPhotoPicker } from '../ui/MultiPhotoPicker';

interface FoundItemsCatalogSearchProps {
  onClaimSubmitted: () => void;
  refreshSignal: number;
  onViewDetails?: (itemId: string) => void;
}

export function FoundItemsCatalogSearch({
  onClaimSubmitted,
  refreshSignal,
  onViewDetails,
}: FoundItemsCatalogSearchProps) {
  const { profile } = useAuth();
  const [items, setItems] = useState<FoundCatalogItem[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    limit: 6,
    total: 0,
    totalPages: 1,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('ALL');
  const [brand, setBrand] = useState('');
  const [color, setColor] = useState('');
  const [location, setLocation] = useState('');
  const [city, setCity] = useState('');
  const [area, setArea] = useState('');
  const [usePreferred, setUsePreferred] = useState(false);
  const [gpsCoords, setGpsCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [locatingGps, setLocatingGps] = useState(false);
  const [gpsMessage, setGpsMessage] = useState<string | null>(null);
  const [radiusKm, setRadiusKm] = useState<number | null>(null);
  const [customRadius, setCustomRadius] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [status, setStatus] = useState<'ALL' | FoundItemStatus>('ALL');
  const [sortBy, setSortBy] = useState<'created_at' | 'found_at' | 'title' | 'nearest'>('found_at');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);

  const [previewItem, setPreviewItem] = useState<FoundCatalogItem | null>(null);
  const [claimTarget, setClaimTarget] = useState<FoundCatalogItem | null>(null);
  const [ownLostItems, setOwnLostItems] = useState<LostItemRecord[]>([]);

  const [selectedLostId, setSelectedLostId] = useState('');
  const [ownershipProof, setOwnershipProof] = useState('');
  const [contactPhone, setContactPhone] = useState(profile?.phone ?? '');
  const [contactEmail, setContactEmail] = useState(profile?.email ?? '');
  const [evidenceFiles, setEvidenceFiles] = useState<File[]>([]);
  const [optimizing, setOptimizing] = useState(false);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [claimSuccess, setClaimSuccess] = useState<string | null>(null);
  const [submittingClaim, setSubmittingClaim] = useState(false);

  const idempotencyKeyRef = useRef<string>(createClientRequestId());

  const runSearch = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await searchFoundCatalog({
        search,
        category,
        brand,
        color,
        location,
        city,
        area,
        lat: gpsCoords?.lat ?? null,
        lng: gpsCoords?.lng ?? null,
        radiusKm,
        usePreferred: usePreferred || (radiusKm !== null && !gpsCoords),
        dateFrom: dateFrom ? new Date(dateFrom).toISOString() : undefined,
        dateTo: dateTo ? new Date(`${dateTo}T23:59:59`).toISOString() : undefined,
        status,
        sortBy,
        sortOrder,
        page,
        limit: 6,
      });
      setItems(res.items);
      setPagination(res.pagination);
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Unable to search found item catalog.'));
    } finally {
      setLoading(false);
    }
  }, [
    area,
    brand,
    category,
    city,
    color,
    dateFrom,
    dateTo,
    gpsCoords,
    location,
    page,
    radiusKm,
    search,
    sortBy,
    sortOrder,
    status,
    usePreferred,
  ]);

  useEffect(() => {
    let active = true;
    const execSearch = async () => {
      try {
        const res = await searchFoundCatalog({
          search,
          category,
          brand,
          color,
          location,
          city,
          area,
          lat: gpsCoords?.lat ?? null,
          lng: gpsCoords?.lng ?? null,
          radiusKm,
          usePreferred: usePreferred || (radiusKm !== null && !gpsCoords),
          dateFrom: dateFrom ? new Date(dateFrom).toISOString() : undefined,
          dateTo: dateTo ? new Date(`${dateTo}T23:59:59`).toISOString() : undefined,
          status,
          sortBy,
          sortOrder,
          page,
          limit: 6,
        });
        if (active) {
          setItems(res.items);
          setPagination(res.pagination);
          setError(null);
        }
      } catch (err) {
        if (active) {
          setError(extractApiErrorMessage(err, 'Unable to search found item catalog.'));
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };
    void execSearch();
    return () => {
      active = false;
    };
  }, [
    area,
    brand,
    category,
    city,
    color,
    dateFrom,
    dateTo,
    gpsCoords,
    location,
    page,
    radiusKm,
    refreshSignal,
    search,
    sortBy,
    sortOrder,
    status,
    usePreferred,
  ]);

  const handleUseGpsFilter = () => {
    setGpsMessage(null);
    if (!('geolocation' in navigator)) {
      setGpsMessage('Browser geolocation unavailable; using saved preferred location or city filter.');
      return;
    }
    setLocatingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsCoords({
          lat: Math.round(pos.coords.latitude * 1_000_000) / 1_000_000,
          lng: Math.round(pos.coords.longitude * 1_000_000) / 1_000_000,
        });
        setUsePreferred(false);
        setSortBy('nearest');
        if (radiusKm === null) {
          setRadiusKm(10);
          setCustomRadius('10');
        }
        setPage(1);
        setLocatingGps(false);
      },
      () => {
        setLocatingGps(false);
        setGpsMessage('GPS denied. Filter by city, area, or saved location instead.');
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const openClaimModal = async (item: FoundCatalogItem) => {
    setClaimTarget(item);
    setClaimError(null);
    setOwnershipProof('');
    setSelectedLostId('');
    setContactPhone(profile?.phone ?? '');
    setContactEmail(profile?.email ?? '');
    setEvidenceFiles([]);
    idempotencyKeyRef.current = createClientRequestId();
    try {
      const myLost = await fetchMyLostItems();
      setOwnLostItems(myLost.filter((l) => l.status === 'OPEN' || l.status === 'MATCHED'));
    } catch {
      setOwnLostItems([]);
    }
  };

  const handleSubmitClaim = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!claimTarget || submittingClaim) return;

    setClaimError(null);
    if (ownershipProof.trim().length < 10) {
      setClaimError('Provide detailed ownership proof (at least 10 characters, e.g., unique marks, serial suffix, or contents).');
      return;
    }

    setSubmittingClaim(true);
    try {
      const created = await submitOwnershipClaim({
        foundItemId: claimTarget.id,
        lostItemId: selectedLostId || undefined,
        ownershipProof,
        claimantContactPhone: contactPhone || undefined,
        claimantContactEmail: contactEmail || undefined,
        evidencePhotos: evidenceFiles,
        idempotencyKey: idempotencyKeyRef.current,
      });

      setClaimSuccess(
        `Claim ${created.claim_code} submitted for "${claimTarget.title}" (${claimTarget.reference_code}). Track review progress below.`,
      );
      setClaimTarget(null);
      onClaimSubmitted();
      void runSearch();
    } catch (err) {
      setClaimError(extractApiErrorMessage(err, 'Failed to submit ownership claim.'));
    } finally {
      setSubmittingClaim(false);
    }
  };

  return (
    <section className="min-w-0 space-y-6 border border-swiss-black bg-white p-4 sm:p-6">
      <div className="flex flex-col gap-3 border-b border-swiss-line pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 className="font-display text-sm font-bold uppercase tracking-[0.14em] text-swiss-black">
            Search Found Items
          </h2>
          <p className="mt-0.5 font-mono text-[11px] text-swiss-muted">
            Public-safe custody catalog ({pagination.total}{' '}
            {pagination.total === 1 ? 'record' : 'records'} matched)
          </p>
        </div>

        <div className="flex w-full items-center gap-2 sm:w-auto">
          <select
            aria-label="Sort found items"
            value={`${sortBy}:${sortOrder}`}
            onChange={(e) => {
              const [col, ord] = e.target.value.split(':') as [
                'created_at' | 'found_at' | 'title' | 'nearest',
                'asc' | 'desc',
              ];
              setSortBy(col);
              setSortOrder(ord);
              setPage(1);
            }}
            className="min-h-[40px] w-full border border-swiss-black bg-white px-3 py-1.5 font-mono text-xs focus:border-swiss-red focus:outline-none sm:w-auto"
          >
            <option value="found_at:desc">Sort: Most Recently Found</option>
            <option value="nearest:asc">Sort: Nearest First</option>
            <option value="found_at:asc">Sort: Oldest Found</option>
            <option value="created_at:desc">Sort: Recently Logged</option>
            <option value="title:asc">Sort: Title A-Z</option>
          </select>
        </div>
      </div>

      {error && <AlertBanner variant="error" message={error} />}
      {claimSuccess && <AlertBanner variant="success" message={claimSuccess} />}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="relative sm:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-swiss-muted" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search item name, reference code, description..."
            aria-label="Search found items keyword"
            className="w-full border border-swiss-black bg-white py-2 pl-9 pr-3 text-sm focus:border-swiss-red focus:outline-none"
          />
        </div>

        <select
          aria-label="Filter found catalog by category"
          value={category}
          onChange={(e) => {
            setCategory(e.target.value);
            setPage(1);
          }}
          className="border border-swiss-black bg-white px-3 py-2 text-sm focus:border-swiss-red focus:outline-none"
        >
          <option value="ALL">All Categories</option>
          {FOUND_ITEM_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter found catalog by status"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value as 'ALL' | FoundItemStatus);
            setPage(1);
          }}
          className="border border-swiss-black bg-white px-3 py-2 text-sm focus:border-swiss-red focus:outline-none"
        >
          <option value="ALL">All Active Catalog Statuses</option>
          <option value="AVAILABLE">AVAILABLE</option>
          <option value="MATCHED">MATCHED</option>
          <option value="CLAIMED">CLAIMED</option>
          <option value="RETURNED">RETURNED</option>
        </select>

        <input
          type="text"
          value={brand}
          onChange={(e) => {
            setBrand(e.target.value);
            setPage(1);
          }}
          placeholder="Filter by brand..."
          aria-label="Filter by brand"
          className="border border-swiss-black bg-white px-3 py-2 text-sm focus:border-swiss-red focus:outline-none"
        />

        <input
          type="text"
          value={color}
          onChange={(e) => {
            setColor(e.target.value);
            setPage(1);
          }}
          placeholder="Filter by color..."
          aria-label="Filter by color"
          className="border border-swiss-black bg-white px-3 py-2 text-sm focus:border-swiss-red focus:outline-none"
        />

        <CityCombobox
          value={city}
          onChange={(cityName, preset) => {
            setCity(cityName);
            if (preset && !gpsCoords && radiusKm === null) {
              setGpsCoords({ lat: preset.lat, lng: preset.lng });
            }
            setPage(1);
          }}
          placeholder="City (Salem, Chennai, Coimbatore...)"
          ariaLabel="Filter found items by city"
        />

        <input
          type="text"
          value={area}
          onChange={(e) => {
            setArea(e.target.value);
            setPage(1);
          }}
          placeholder="Area / Locality..."
          aria-label="Filter found items by area"
          className="border border-swiss-black bg-white px-3 py-2 text-sm focus:border-swiss-red focus:outline-none"
        />

        <input
          type="text"
          value={location}
          onChange={(e) => {
            setLocation(e.target.value);
            setPage(1);
          }}
          placeholder="Location / Landmark..."
          aria-label="Filter by location"
          className="border border-swiss-black bg-white px-3 py-2 text-sm focus:border-swiss-red focus:outline-none"
        />

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <input
            type="date"
            aria-label="Found from date"
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value);
              setPage(1);
            }}
            className="min-w-0 w-full border border-swiss-black bg-white px-2.5 py-2 font-mono text-xs focus:border-swiss-red focus:outline-none"
          />
          <input
            type="date"
            aria-label="Found to date"
            value={dateTo}
            onChange={(e) => {
              setDateTo(e.target.value);
              setPage(1);
            }}
            className="min-w-0 w-full border border-swiss-black bg-white px-2.5 py-2 font-mono text-xs focus:border-swiss-red focus:outline-none"
          />
        </div>
      </div>

      {/* GPS & Radius Distance Filter Bar */}
      <div className="flex flex-wrap items-center gap-2 border border-swiss-line bg-swiss-surface p-3">
        <button
          type="button"
          disabled={locatingGps}
          onClick={handleUseGpsFilter}
          className="inline-flex min-h-[34px] items-center gap-1.5 border border-swiss-black bg-white px-2.5 py-1 font-mono text-xs uppercase text-swiss-black hover:bg-swiss-black hover:text-white disabled:opacity-60"
        >
          {locatingGps ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Crosshair className="h-3.5 w-3.5 text-swiss-red" />
          )}
          <span>{gpsCoords ? 'GPS Active' : 'Use My Location'}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setGpsCoords(null);
            setUsePreferred((p) => !p);
            setSortBy((prev) => (prev === 'nearest' ? 'found_at' : 'nearest'));
            setPage(1);
          }}
          className={`min-h-[34px] border px-2.5 py-1 font-mono text-xs uppercase ${
            usePreferred
              ? 'border-swiss-black bg-swiss-black text-white'
              : 'border-swiss-black bg-white text-swiss-black hover:bg-white'
          }`}
        >
          <span className="inline-flex items-center gap-1">
            <MapPin className="h-3 w-3 text-swiss-red" />
            <span>Saved Area</span>
          </span>
        </button>

        <span className="ml-1 font-mono text-[11px] font-bold uppercase text-swiss-muted">
          Distance:
        </span>
        {[null, 1, 5, 10, 25].map((km) => (
          <button
            key={km === null ? 'ALL' : km}
            type="button"
            onClick={() => {
              setRadiusKm(km);
              setCustomRadius(km === null ? '' : String(km));
              if (km !== null && !gpsCoords && !usePreferred) {
                setUsePreferred(true);
              }
              setPage(1);
            }}
            className={`min-h-[34px] border px-2.5 py-1 font-mono text-xs ${
              radiusKm === km
                ? 'border-swiss-red bg-swiss-red text-white'
                : 'border-swiss-black bg-white text-swiss-black hover:bg-white'
            }`}
          >
            {km === null ? 'Any' : `${km} km`}
          </button>
        ))}

        <div className="flex items-center gap-1.5">
          <input
            type="number"
            min={0.5}
            max={500}
            step={0.5}
            value={customRadius}
            onChange={(e) => {
              setCustomRadius(e.target.value);
              const parsed = Number(e.target.value);
              if (Number.isFinite(parsed) && parsed >= 0.5 && parsed <= 500) {
                setRadiusKm(parsed);
                if (!gpsCoords && !usePreferred) setUsePreferred(true);
                setPage(1);
              } else if (e.target.value === '') {
                setRadiusKm(null);
                setPage(1);
              }
            }}
            placeholder="Custom km"
            aria-label="Custom found items distance radius in km"
            className="w-24 border border-swiss-black bg-white px-2 py-1 font-mono text-xs"
          />
        </div>

        {gpsMessage && (
          <span className="font-mono text-[11px] text-swiss-red">{gpsMessage}</span>
        )}
      </div>

      {loading ? (
        <div className="border border-swiss-line bg-swiss-surface p-6 font-mono text-xs text-swiss-muted">
          Searching found items in Supabase...
        </div>
      ) : items.length === 0 ? (
        <div className="border border-swiss-line bg-swiss-surface p-6 font-mono text-xs text-swiss-muted">
          No found items matched your search criteria. Try broadening your filters or check back later.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 xl:grid-cols-3">
          {items.map((item) => {
            const displayUrl = item.signed_image_urls[0] ?? item.thumbnail_urls?.[0];
            const canClaim =
              (item.status === 'AVAILABLE' || item.status === 'MATCHED') &&
              profile?.role === 'USER';

            return (
              <article
                key={item.id}
                className="flex min-w-0 flex-col justify-between border border-swiss-black bg-white p-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-mono text-[11px] font-bold text-swiss-red">
                        {item.reference_code}
                      </p>
                      <h3 className="font-display text-base font-bold text-swiss-black">
                        {item.title}
                      </h3>
                    </div>
                    <span className="border border-swiss-black px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-swiss-black">
                      {item.status}
                    </span>
                  </div>

                  <ItemImage
                    src={displayUrl}
                    alt={item.title}
                    category={item.category}
                    titleHint={item.title}
                    fit="contain"
                    zoomable
                    fullUrls={item.signed_image_urls}
                    lightboxTitle={item.title}
                    lightboxSubtitle={`${item.reference_code} · ${item.category}`}
                    className="h-48 w-full border border-swiss-line bg-swiss-surface p-1"
                  />

                  <p className="line-clamp-2 text-xs text-swiss-ink">{item.description}</p>

                  <dl className="space-y-1 border-t border-swiss-line pt-2 font-mono text-[11px] text-swiss-muted">
                    <div className="flex justify-between gap-2">
                      <dt>Category:</dt>
                      <dd className="text-swiss-black">{item.category}</dd>
                    </div>
                    {(item.brand || item.color) && (
                      <div className="flex justify-between gap-2">
                        <dt>Brand / Color:</dt>
                        <dd className="text-swiss-black">
                          {[item.brand, item.color].filter(Boolean).join(' · ')}
                        </dd>
                      </div>
                    )}
                    {(item.city || item.area) && (
                      <div className="flex justify-between gap-2">
                        <dt>City / Area:</dt>
                        <dd className="truncate text-swiss-black">
                          {[item.area, item.city].filter(Boolean).join(', ')}
                        </dd>
                      </div>
                    )}
                    <div className="flex justify-between gap-2">
                      <dt>Found Location:</dt>
                      <dd className="truncate text-swiss-black">{item.found_location}</dd>
                    </div>
                    {typeof item.distanceKm === 'number' && (
                      <div className="flex justify-between gap-2">
                        <dt>Distance:</dt>
                        <dd className="font-bold text-swiss-red">{item.distanceKm} km away</dd>
                      </div>
                    )}
                    <div className="flex justify-between gap-2">
                      <dt>Found Date:</dt>
                      <dd className="text-swiss-black">
                        {new Date(item.found_at).toLocaleDateString()}
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="mt-4 flex flex-col gap-2 border-t border-swiss-line pt-3">
                  {onViewDetails && (
                    <button
                      type="button"
                      onClick={() => onViewDetails(item.id)}
                      className="inline-flex w-full items-center justify-center gap-2 border border-swiss-black bg-white px-4 py-2 font-display text-xs font-semibold uppercase tracking-[0.14em] text-swiss-black hover:bg-swiss-surface"
                    >
                      <Eye className="h-4 w-4" />
                      <span>View Details</span>
                    </button>
                  )}

                  {canClaim ? (
                    <button
                      type="button"
                      onClick={() => void openClaimModal(item)}
                      className="inline-flex w-full items-center justify-center gap-2 bg-swiss-red px-4 py-2 font-display text-xs font-semibold uppercase tracking-[0.14em] text-white hover:bg-swiss-red-dark"
                    >
                      <ShieldCheck className="h-4 w-4" />
                      <span>Claim Item</span>
                    </button>
                  ) : profile?.role === 'USER' ? (
                    <p className="text-center font-mono text-[11px] uppercase text-swiss-muted">
                      Item currently {item.status}
                    </p>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {pagination.totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-swiss-line pt-4">
          <p className="font-mono text-xs text-swiss-muted">
            Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={pagination.page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex min-h-[38px] items-center gap-1 border border-swiss-black px-3 py-1.5 font-mono text-xs uppercase disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              <span>Prev</span>
            </button>
            <button
              type="button"
              disabled={pagination.page >= pagination.totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="inline-flex min-h-[38px] items-center gap-1 border border-swiss-black px-3 py-1.5 font-mono text-xs uppercase disabled:opacity-40"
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
        title={previewItem?.title ?? 'Found Item Photo'}
        subtitle={previewItem ? `${previewItem.reference_code} · ${previewItem.category}` : undefined}
        onClose={() => setPreviewItem(null)}
      />

      {claimTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Submit claim for ${claimTarget.title}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-4"
        >
          <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto border border-swiss-black bg-white p-4 sm:p-6">
            <div className="flex items-center justify-between border-b border-swiss-line pb-3">
              <div>
                <p className="font-mono text-xs font-bold text-swiss-red">
                  Ownership Claim · {claimTarget.reference_code}
                </p>
                <h3 className="font-display text-lg font-bold text-swiss-black">
                  {claimTarget.title}
                </h3>
              </div>
              <button
                type="button"
                disabled={submittingClaim}
                onClick={() => setClaimTarget(null)}
                className="border border-swiss-black p-2"
                aria-label="Close claim dialog"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSubmitClaim(e)} className="mt-4 space-y-4">
              {claimError && <AlertBanner variant="error" message={claimError} />}

              {ownLostItems.length > 0 && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="claim-lost-link"
                    className="block font-display text-xs font-semibold uppercase tracking-[0.14em]"
                  >
                    Link Your Lost Item Report (Optional)
                  </label>
                  <select
                    id="claim-lost-link"
                    value={selectedLostId}
                    onChange={(e) => setSelectedLostId(e.target.value)}
                    className="w-full border border-swiss-black bg-white px-3 py-2 text-sm"
                  >
                    <option value="">None (direct found-item claim)</option>
                    {ownLostItems.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.reference_code} — {l.title} ({l.status})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor="claim-proof"
                  className="block font-display text-xs font-semibold uppercase tracking-[0.14em]"
                >
                  Ownership Proof &amp; Secret Identifying Details *
                </label>
                <textarea
                  id="claim-proof"
                  rows={4}
                  disabled={submittingClaim}
                  value={ownershipProof}
                  onChange={(e) => setOwnershipProof(e.target.value)}
                  placeholder="Describe non-public identifying features (serial suffix, lockscreen, contents inside, unique scratches, receipt details)..."
                  className="w-full border border-swiss-black bg-white px-3 py-2 text-sm focus:border-swiss-red focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label
                    htmlFor="claim-phone"
                    className="block font-display text-xs font-semibold uppercase tracking-[0.14em]"
                  >
                    Contact Phone
                  </label>
                  <input
                    id="claim-phone"
                    type="tel"
                    disabled={submittingClaim}
                    value={contactPhone}
                    onChange={(e) => setContactPhone(e.target.value)}
                    className="w-full border border-swiss-black bg-white px-3 py-2 text-sm"
                  />
                </div>
                <div className="space-y-1.5">
                  <label
                    htmlFor="claim-email"
                    className="block font-display text-xs font-semibold uppercase tracking-[0.14em]"
                  >
                    Contact Email
                  </label>
                  <input
                    id="claim-email"
                    type="email"
                    disabled={submittingClaim}
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    className="w-full border border-swiss-black bg-white px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <MultiPhotoPicker
                id="claim-evidence-file"
                label="Attach Proof / Receipt Photos (Optional)"
                disabled={submittingClaim}
                maxFiles={4}
                onChange={(files, opt, err) => {
                  setEvidenceFiles(files);
                  setOptimizing(opt);
                  if (err) setClaimError(err);
                }}
              />

              <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:items-center sm:justify-end sm:gap-3">
                <button
                  type="button"
                  disabled={submittingClaim}
                  onClick={() => setClaimTarget(null)}
                  className="min-h-[42px] w-full border border-swiss-black px-4 py-2 font-display text-xs font-semibold uppercase tracking-wider sm:w-auto"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingClaim || optimizing}
                  className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 bg-swiss-red px-5 py-2 font-display text-xs font-semibold uppercase tracking-wider text-white hover:bg-swiss-red-dark disabled:opacity-60 sm:w-auto"
                >
                  {(submittingClaim || optimizing) && (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  )}
                  <span>{submittingClaim ? 'Submitting...' : 'Submit Claim'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
