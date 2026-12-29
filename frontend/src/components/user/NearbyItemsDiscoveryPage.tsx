import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ChevronLeft,
  ChevronRight,
  Compass,
  Crosshair,
  Loader2,
  MapPin,
  Search,
} from 'lucide-react';
import { searchNearbyItems } from '../../lib/locationApi';
import { extractApiErrorMessage } from '../../lib/api';
import { FOUND_ITEM_CATEGORIES } from '../../types/foundItems';
import {
  DiscoverySortBy,
  DiscoveryTypeFilter,
  NearbyDiscoveryItem,
  NearbyDiscoveryResponse,
} from '../../types/location';
import { LeafletMap } from '../map/LeafletMap';
import { CityCombobox } from '../map/CityCombobox';
import { AlertBanner } from '../ui/AlertBanner';
import { ItemImage } from '../ui/ItemImage';

interface NearbyItemsDiscoveryPageProps {
  onOpenFoundItem: (itemId: string) => void;
  onOpenLostItem: (itemId: string) => void;
}

const RADIUS_OPTIONS = [1, 5, 10, 25];

export function NearbyItemsDiscoveryPage({
  onOpenFoundItem,
  onOpenLostItem,
}: NearbyItemsDiscoveryPageProps) {
  const [typeFilter, setTypeFilter] = useState<DiscoveryTypeFilter>('ALL');
  const [radiusKm, setRadiusKm] = useState<number>(10);
  const [customRadius, setCustomRadius] = useState<string>('10');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('ALL');
  const [city, setCity] = useState('');
  const [area, setArea] = useState('');
  const [pincode, setPincode] = useState('');
  const [sortBy, setSortBy] = useState<DiscoverySortBy>('nearest');
  const [page, setPage] = useState(1);

  const [gpsOverride, setGpsOverride] = useState<{
    lat: number;
    lng: number;
  } | null>(null);
  const [locatingGps, setLocatingGps] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);

  const [data, setData] = useState<NearbyDiscoveryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [radiusInitialized, setRadiusInitialized] = useState(false);

  useEffect(() => {
    let active = true;
    const execDiscovery = async () => {
      try {
        const res = await searchNearbyItems({
          type: typeFilter,
          lat: gpsOverride?.lat ?? null,
          lng: gpsOverride?.lng ?? null,
          radiusKm,
          search,
          category,
          city,
          area,
          pincode,
          sortBy,
          page,
          limit: 9,
        });
        if (!active) return;
        setData(res);
        setError(null);
        if (!radiusInitialized && res.preferredLocation?.radiusKm) {
          setRadiusKm(res.preferredLocation.radiusKm);
          setCustomRadius(String(res.preferredLocation.radiusKm));
          setRadiusInitialized(true);
        }
      } catch (err) {
        if (active) {
          setError(
            extractApiErrorMessage(err, 'Unable to load nearby lost & found items.'),
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };
    void execDiscovery();
    return () => {
      active = false;
    };
  }, [
    area,
    category,
    city,
    gpsOverride,
    page,
    pincode,
    radiusInitialized,
    radiusKm,
    search,
    sortBy,
    typeFilter,
  ]);

  const handleUseBrowserGps = () => {
    setGpsError(null);
    if (!('geolocation' in navigator)) {
      setGpsError('Browser GPS unavailable. Choose a location on the Location page instead.');
      return;
    }
    setLocatingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsOverride({
          lat: Math.round(pos.coords.latitude * 1_000_000) / 1_000_000,
          lng: Math.round(pos.coords.longitude * 1_000_000) / 1_000_000,
        });
        setPage(1);
        setLocatingGps(false);
      },
      (geoErr) => {
        setLocatingGps(false);
        setGpsError(
          geoErr.code === geoErr.PERMISSION_DENIED
            ? 'GPS permission denied. Filter manually or pick a location in My Location.'
            : 'Unable to fetch GPS position right now.',
        );
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const handleOpenItem = (item: NearbyDiscoveryItem) => {
    if (item.itemType === 'FOUND') {
      onOpenFoundItem(item.id);
    } else {
      onOpenLostItem(item.id);
    }
  };

  const refPoint = data?.referencePoint ?? null;

  return (
    <div className="min-w-0 space-y-6">
      <section className="min-w-0 space-y-5 border border-swiss-black bg-white p-4 sm:p-6">
        <div className="flex flex-col gap-3 border-b border-swiss-line pb-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Compass className="h-4 w-4 shrink-0 text-swiss-red" />
              <h2 className="font-display text-sm font-bold uppercase tracking-[0.14em] text-swiss-black">
                Nearby Lost &amp; Found Map Discovery
              </h2>
            </div>
            <p className="mt-0.5 font-mono text-[11px] text-swiss-muted">
              {refPoint
                ? `Searching within ${refPoint.radiusKm} km of ${
                    refPoint.address ??
                    `${refPoint.latitude.toFixed(4)}, ${refPoint.longitude.toFixed(4)}`
                  }`
                : 'No reference point saved yet — showing active items matching your filters.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={locatingGps}
              onClick={handleUseBrowserGps}
              className="inline-flex min-h-[38px] items-center gap-1.5 border border-swiss-black bg-white px-3 py-1.5 font-mono text-xs uppercase text-swiss-black hover:bg-swiss-surface disabled:opacity-60"
            >
              {locatingGps ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Crosshair className="h-3.5 w-3.5 text-swiss-red" />
              )}
              <span>Use Current GPS</span>
            </button>

            <Link
              to="/dashboard/user/location"
              className="inline-flex min-h-[38px] items-center gap-1.5 bg-swiss-black px-3.5 py-1.5 font-display text-xs font-semibold uppercase tracking-wider text-white hover:bg-swiss-red"
            >
              <MapPin className="h-3.5 w-3.5" />
              <span>{refPoint ? 'Change Location' : 'Set Search Location'}</span>
            </Link>
          </div>
        </div>

        {gpsError && <AlertBanner variant="error" message={gpsError} />}
        {error && <AlertBanner variant="error" message={error} />}

        {/* Item Type Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {(
              [
                ['ALL', 'All Items'],
                ['FOUND', 'Nearby Found Items'],
                ['LOST', 'Nearby Lost Items'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setTypeFilter(key);
                  setPage(1);
                }}
                className={`min-h-[38px] border px-3.5 py-1.5 font-mono text-xs uppercase ${
                  typeFilter === key
                    ? 'border-swiss-red bg-swiss-red text-white'
                    : 'border-swiss-black bg-white text-swiss-black hover:bg-swiss-surface'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <select
            aria-label="Sort nearby items"
            value={sortBy}
            onChange={(e) => {
              setSortBy(e.target.value as DiscoverySortBy);
              setPage(1);
            }}
            className="min-h-[38px] w-full border border-swiss-black bg-white px-3 py-1.5 font-mono text-xs uppercase sm:w-auto"
          >
            <option value="nearest">Sort: Nearest First</option>
            <option value="newest">Sort: Newest First</option>
            <option value="relevant">Sort: Relevant Matches</option>
          </select>
        </div>

        {/* Distance Radius Filters */}
        <div className="flex flex-wrap items-center gap-2 border border-swiss-line bg-swiss-surface p-3">
          <span className="font-mono text-[11px] font-bold uppercase text-swiss-black">
            Radius:
          </span>
          {RADIUS_OPTIONS.map((km) => (
            <button
              key={km}
              type="button"
              onClick={() => {
                setRadiusKm(km);
                setCustomRadius(String(km));
                setPage(1);
              }}
              className={`min-h-[34px] border px-2.5 py-1 font-mono text-xs ${
                radiusKm === km
                  ? 'border-swiss-black bg-swiss-black text-white'
                  : 'border-swiss-black bg-white text-swiss-black hover:bg-swiss-surface'
              }`}
            >
              {km} km
            </button>
          ))}
          <div className="flex items-center gap-1.5">
            <label htmlFor="nearby-custom-radius" className="font-mono text-[11px] text-swiss-muted">
              Custom (km):
            </label>
            <input
              id="nearby-custom-radius"
              type="number"
              min={0.1}
              max={500}
              step={0.5}
              value={customRadius}
              onChange={(e) => {
                setCustomRadius(e.target.value);
                const parsed = Number(e.target.value);
                if (Number.isFinite(parsed) && parsed >= 0.1 && parsed <= 500) {
                  setRadiusKm(parsed);
                  setPage(1);
                }
              }}
              className="w-20 border border-swiss-black bg-white px-2 py-1 font-mono text-xs"
            />
          </div>
        </div>

        {/* Search & City / Area / Pincode Filters */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="relative sm:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-swiss-muted" />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search item name, brand, description..."
              aria-label="Search nearby items keyword"
              className="w-full border border-swiss-black bg-white py-2 pl-9 pr-3 text-sm focus:border-swiss-red focus:outline-none"
            />
          </div>

          <select
            aria-label="Filter nearby items by category"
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

          <CityCombobox
            value={city}
            onChange={(cityName) => {
              setCity(cityName);
              setPage(1);
            }}
            placeholder="City (Salem, Chennai...)"
            ariaLabel="Filter by city"
          />

          <input
            type="text"
            value={area}
            onChange={(e) => {
              setArea(e.target.value);
              setPage(1);
            }}
            placeholder="Area / Landmark..."
            aria-label="Filter by area"
            className="border border-swiss-black bg-white px-3 py-2 text-sm focus:border-swiss-red focus:outline-none"
          />

          <input
            type="text"
            value={pincode}
            onChange={(e) => {
              setPincode(e.target.value);
              setPage(1);
            }}
            placeholder="Pincode..."
            aria-label="Filter by pincode"
            className="border border-swiss-black bg-white px-3 py-2 text-sm focus:border-swiss-red focus:outline-none"
          />
        </div>

        {/* Interactive OpenStreetMap Markers */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-flex h-4 w-4 items-center justify-center bg-swiss-red text-[9px] font-bold text-white">
                  F
                </span>
                <span>Found Items</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-flex h-4 w-4 items-center justify-center bg-swiss-black text-[9px] font-bold text-white">
                  L
                </span>
                <span>Lost Items</span>
              </span>
              {refPoint && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block h-3 w-3 rounded-full border border-swiss-black bg-swiss-red" />
                  <span>Your Location ({refPoint.radiusKm} km ring)</span>
                </span>
              )}
            </div>
            <span className="text-swiss-muted">
              {data?.counts.locatedCount ?? 0} map pins · {data?.counts.unavailableCount ?? 0} without coordinates
            </span>
          </div>

          <LeafletMap
            mode="discovery"
            selectedLat={refPoint?.latitude ?? null}
            selectedLng={refPoint?.longitude ?? null}
            radiusKm={refPoint?.radiusKm ?? null}
            markers={data?.mapMarkers ?? []}
            onOpenMarkerItem={handleOpenItem}
            heightClassName="h-72 sm:h-80 lg:h-96"
          />
        </div>

        {/* Nearby Item Cards */}
        {loading ? (
          <div className="flex items-center gap-2 border border-swiss-line bg-swiss-surface p-6 font-mono text-xs text-swiss-muted">
            <Loader2 className="h-4 w-4 animate-spin text-swiss-red" />
            <span>Searching nearby database records...</span>
          </div>
        ) : !data || data.items.length === 0 ? (
          <div className="border border-swiss-line bg-swiss-surface p-6 font-mono text-xs text-swiss-muted">
            No items matched within your selected filters and radius. Try increasing your distance radius or clearing city/area filters.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 xl:grid-cols-3">
            {data.items.map((item) => (
              <article
                key={`${item.itemType}-${item.id}`}
                className="flex min-w-0 flex-col justify-between border border-swiss-black bg-white p-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-white ${
                            item.itemType === 'FOUND' ? 'bg-swiss-red' : 'bg-swiss-black'
                          }`}
                        >
                          {item.itemType}
                        </span>
                        <span className="font-mono text-[11px] font-bold text-swiss-red">
                          {item.reference_code}
                        </span>
                      </div>
                      <h3 className="mt-1 font-display text-base font-bold text-swiss-black">
                        {item.title}
                      </h3>
                    </div>

                    <span className="shrink-0 border border-swiss-black px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-swiss-black">
                      {item.status}
                    </span>
                  </div>

                  <ItemImage
                    src={item.signed_image_urls[0] ?? item.thumbnail_urls[0]}
                    alt={item.title}
                    category={item.category}
                    titleHint={item.title}
                    fit="contain"
                    zoomable
                    fullUrls={item.signed_image_urls}
                    lightboxTitle={item.title}
                    lightboxSubtitle={`${item.itemType} · ${item.reference_code}`}
                    className="h-48 w-full border border-swiss-line bg-swiss-surface p-1"
                  />

                  <p className="line-clamp-2 text-xs text-swiss-ink">{item.description}</p>

                  <dl className="space-y-1 border-t border-swiss-line pt-2 font-mono text-[11px] text-swiss-muted">
                    <div className="flex justify-between gap-2">
                      <dt>Category:</dt>
                      <dd className="text-swiss-black">{item.category}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt>City / Area:</dt>
                      <dd className="truncate text-swiss-black">
                        {item.area || item.city
                          ? [item.area, item.city, item.state].filter(Boolean).join(', ')
                          : item.locationLabel}
                      </dd>
                    </div>
                    {item.landmark && (
                      <div className="flex justify-between gap-2">
                        <dt>Landmark:</dt>
                        <dd className="truncate text-swiss-black">{item.landmark}</dd>
                      </div>
                    )}
                    <div className="flex justify-between gap-2">
                      <dt>Distance:</dt>
                      <dd
                        className={`font-bold ${
                          item.distanceKm !== null ? 'text-swiss-red' : 'text-swiss-muted'
                        }`}
                      >
                        {item.distanceKm !== null
                          ? `${item.distanceKm} km away`
                          : 'Location unavailable'}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt>Date:</dt>
                      <dd className="text-swiss-black">
                        {new Date(item.occurredAt).toLocaleDateString()}
                      </dd>
                    </div>
                  </dl>
                </div>

                <button
                  type="button"
                  onClick={() => handleOpenItem(item)}
                  className="mt-4 min-h-[40px] w-full border border-swiss-black bg-white px-4 py-2 font-display text-xs font-semibold uppercase tracking-[0.14em] text-swiss-black hover:bg-swiss-black hover:text-white"
                >
                  Open Item Details
                </button>
              </article>
            ))}
          </div>
        )}

        {data && data.pagination.totalPages > 1 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-swiss-line pt-4">
            <p className="font-mono text-xs text-swiss-muted">
              Page {data.pagination.page} of {data.pagination.totalPages} ({data.pagination.total} items)
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={data.pagination.page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex min-h-[38px] items-center gap-1 border border-swiss-black px-3 py-1.5 font-mono text-xs uppercase disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                <span>Prev</span>
              </button>
              <button
                type="button"
                disabled={data.pagination.page >= data.pagination.totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="inline-flex min-h-[38px] items-center gap-1 border border-swiss-black px-3 py-1.5 font-mono text-xs uppercase disabled:opacity-40"
              >
                <span>Next</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Clearly Identified Location-Unavailable Section when reference location active */}
        {refPoint && data && data.locationUnavailableItems.length > 0 && (
          <div className="space-y-3 border-t border-swiss-black pt-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-xs font-bold uppercase tracking-[0.14em] text-swiss-black">
                Items Without Map Coordinates ({data.locationUnavailableItems.length})
              </h3>
              <span className="font-mono text-[10px] uppercase text-swiss-muted">
                Location Coordinates Unavailable (Excluded From Radius Pinning)
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
              {data.locationUnavailableItems.slice(0, 6).map((item) => (
                <button
                  key={`unloc-${item.itemType}-${item.id}`}
                  type="button"
                  onClick={() => handleOpenItem(item)}
                  className="flex items-start gap-3 border border-swiss-line bg-swiss-surface p-3 text-left hover:border-swiss-black"
                >
                  <ItemImage
                    src={item.thumbnail_urls[0] ?? item.signed_image_urls[0]}
                    alt={item.title}
                    category={item.category}
                    titleHint={item.title}
                    compact
                    className="h-14 w-14 shrink-0 border border-swiss-line bg-white"
                    emptyLabel="No Photo"
                  />
                  <div className="min-w-0 flex-1 space-y-0.5 text-xs">
                    <p className="font-mono text-[10px] font-bold text-swiss-red">
                      {item.itemType} · {item.reference_code}
                    </p>
                    <p className="truncate font-display font-bold text-swiss-black">
                      {item.title}
                    </p>
                    <p className="truncate font-mono text-[11px] text-swiss-muted">
                      {item.locationLabel} · Location unavailable
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
