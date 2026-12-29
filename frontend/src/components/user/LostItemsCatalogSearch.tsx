import { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Eye,
  Loader2,
  MapPin,
  Search,
} from 'lucide-react';
import { extractApiErrorMessage } from '../../lib/api';
import { searchLostCatalog } from '../../lib/lostItemsApi';
import {
  LOST_ITEM_CATEGORIES,
  LostCatalogItem,
  LostItemStatus,
} from '../../types/lostItems';
import { PaginationMeta } from '../../types/operations';
import { CityCombobox } from '../map/CityCombobox';
import { AlertBanner } from '../ui/AlertBanner';
import { ItemImage } from '../ui/ItemImage';

interface LostItemsCatalogSearchProps {
  refreshSignal: number;
  onViewDetails: (itemId: string) => void;
}

export function LostItemsCatalogSearch({
  refreshSignal,
  onViewDetails,
}: LostItemsCatalogSearchProps) {
  const [items, setItems] = useState<LostCatalogItem[]>([]);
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
  const [status, setStatus] = useState<'ALL' | LostItemStatus>('ALL');
  const [sortBy, setSortBy] = useState<'created_at' | 'lost_at' | 'title' | 'nearest'>('lost_at');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);

  useEffect(() => {
    let active = true;
    const execSearch = async () => {
      try {
        const res = await searchLostCatalog({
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
          setError(extractApiErrorMessage(err, 'Unable to search lost items directory.'));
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

  const handleUseGps = () => {
    setGpsMessage(null);
    if (!('geolocation' in navigator)) {
      setGpsMessage('Browser GPS unavailable; using saved preferred location or city filter.');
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

  return (
    <section className="min-w-0 space-y-6 border border-swiss-black bg-white p-4 sm:p-6">
      <div className="flex flex-col gap-3 border-b border-swiss-line pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 className="font-display text-sm font-bold uppercase tracking-[0.14em] text-swiss-black">
            Browse Lost Items
          </h2>
          <p className="mt-0.5 font-mono text-[11px] text-swiss-muted">
            Privacy-safe missing-item listings ({pagination.total}{' '}
            {pagination.total === 1 ? 'record' : 'records'} matched)
          </p>
        </div>

        <select
          aria-label="Sort lost items"
          value={`${sortBy}:${sortOrder}`}
          onChange={(e) => {
            const [col, ord] = e.target.value.split(':') as [
              'created_at' | 'lost_at' | 'title' | 'nearest',
              'asc' | 'desc',
            ];
            setSortBy(col);
            setSortOrder(ord);
            setPage(1);
          }}
          className="min-h-[40px] w-full border border-swiss-black bg-white px-3 py-1.5 font-mono text-xs focus:border-swiss-red focus:outline-none sm:w-auto"
        >
          <option value="lost_at:desc">Sort: Newest Lost</option>
          <option value="nearest:asc">Sort: Nearest First</option>
          <option value="lost_at:asc">Sort: Oldest Lost</option>
          <option value="created_at:desc">Sort: Recently Reported</option>
          <option value="title:asc">Sort: Title A-Z</option>
        </select>
      </div>

      {error && <AlertBanner variant="error" message={error} />}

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
            placeholder="Search lost item name, reference code, description..."
            aria-label="Search lost items keyword"
            className="w-full border border-swiss-black bg-white py-2 pl-9 pr-3 text-sm focus:border-swiss-red focus:outline-none"
          />
        </div>

        <select
          aria-label="Filter lost catalog by category"
          value={category}
          onChange={(e) => {
            setCategory(e.target.value);
            setPage(1);
          }}
          className="border border-swiss-black bg-white px-3 py-2 text-sm focus:border-swiss-red focus:outline-none"
        >
          <option value="ALL">All Categories</option>
          {LOST_ITEM_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter lost catalog by status"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value as 'ALL' | LostItemStatus);
            setPage(1);
          }}
          className="border border-swiss-black bg-white px-3 py-2 text-sm focus:border-swiss-red focus:outline-none"
        >
          <option value="ALL">All Active Lost Statuses</option>
          <option value="OPEN">OPEN</option>
          <option value="MATCHED">MATCHED</option>
          <option value="RECOVERED">RECOVERED</option>
        </select>

        <input
          type="text"
          value={brand}
          onChange={(e) => {
            setBrand(e.target.value);
            setPage(1);
          }}
          placeholder="Filter by brand..."
          aria-label="Filter lost items by brand"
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
          aria-label="Filter lost items by color"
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
          placeholder="City (Salem, Chennai, Madurai...)"
          ariaLabel="Filter lost items by city"
        />

        <input
          type="text"
          value={area}
          onChange={(e) => {
            setArea(e.target.value);
            setPage(1);
          }}
          placeholder="Area / Locality..."
          aria-label="Filter lost items by area"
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
          aria-label="Filter lost items by location"
          className="border border-swiss-black bg-white px-3 py-2 text-sm focus:border-swiss-red focus:outline-none sm:col-span-2"
        />

        <div className="grid grid-cols-1 gap-2 sm:col-span-2 sm:grid-cols-2">
          <input
            type="date"
            aria-label="Lost from date"
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value);
              setPage(1);
            }}
            className="min-w-0 w-full border border-swiss-black bg-white px-2.5 py-2 font-mono text-xs focus:border-swiss-red focus:outline-none"
          />
          <input
            type="date"
            aria-label="Lost to date"
            value={dateTo}
            onChange={(e) => {
              setDateTo(e.target.value);
              setPage(1);
            }}
            className="min-w-0 w-full border border-swiss-black bg-white px-2.5 py-2 font-mono text-xs focus:border-swiss-red focus:outline-none"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 border border-swiss-line bg-swiss-surface p-3">
        <button
          type="button"
          disabled={locatingGps}
          onClick={handleUseGps}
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
            setSortBy((prev) => (prev === 'nearest' ? 'lost_at' : 'nearest'));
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
          aria-label="Custom lost items distance radius in km"
          className="w-24 border border-swiss-black bg-white px-2 py-1 font-mono text-xs"
        />

        {gpsMessage && (
          <span className="font-mono text-[11px] text-swiss-red">{gpsMessage}</span>
        )}
      </div>

      {loading ? (
        <div className="border border-swiss-line bg-swiss-surface p-6 font-mono text-xs text-swiss-muted">
          Loading lost item listings from Supabase...
        </div>
      ) : items.length === 0 ? (
        <div className="border border-swiss-line bg-swiss-surface p-6 font-mono text-xs text-swiss-muted">
          No lost item listings matched your current filters.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 xl:grid-cols-3">
          {items.map((item) => {
            const displayUrl = item.signed_image_urls[0] ?? item.thumbnail_urls?.[0];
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
                    lightboxSubtitle={`LOST · ${item.reference_code}`}
                    className="h-48 w-full border border-swiss-line bg-swiss-surface p-1"
                    emptyLabel="No Photo Available"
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
                      <dt>Last Seen:</dt>
                      <dd className="truncate text-swiss-black">{item.lost_location}</dd>
                    </div>
                    {typeof item.distanceKm === 'number' && (
                      <div className="flex justify-between gap-2">
                        <dt>Distance:</dt>
                        <dd className="font-bold text-swiss-red">{item.distanceKm} km away</dd>
                      </div>
                    )}
                    <div className="flex justify-between gap-2">
                      <dt>Lost Date:</dt>
                      <dd className="text-swiss-black">
                        {new Date(item.lost_at).toLocaleDateString()}
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="mt-4 border-t border-swiss-line pt-3">
                  <button
                    type="button"
                    onClick={() => onViewDetails(item.id)}
                    className="inline-flex min-h-[40px] w-full items-center justify-center gap-2 border border-swiss-black bg-white px-4 py-2 font-display text-xs font-semibold uppercase tracking-[0.14em] text-swiss-black hover:bg-swiss-surface"
                  >
                    <Eye className="h-4 w-4" />
                    <span>View Details</span>
                  </button>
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
    </section>
  );
}
