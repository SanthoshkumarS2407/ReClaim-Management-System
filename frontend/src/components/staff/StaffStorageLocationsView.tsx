import { useCallback, useEffect, useState } from 'react';
import { MapPin, RefreshCw } from 'lucide-react';
import { extractApiErrorMessage } from '../../lib/api';
import { fetchStorageLocations } from '../../lib/foundItemsApi';
import { StorageLocation } from '../../types/foundItems';
import { AlertBanner } from '../ui/AlertBanner';

export function StaffStorageLocationsView() {
  const [locations, setLocations] = useState<StorageLocation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadLocations = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchStorageLocations(false);
      setLocations(data);
    } catch (err) {
      setError(
        extractApiErrorMessage(err, 'Failed to load custody storage locations.'),
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const data = await fetchStorageLocations(false);
        if (active) {
          setLocations(data);
          setError(null);
        }
      } catch (err) {
        if (active) {
          setError(
            extractApiErrorMessage(err, 'Failed to load custody storage locations.'),
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, []);

  return (
    <section className="min-w-0 space-y-5 border border-swiss-black bg-white p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-swiss-line pb-4">
        <div className="flex min-w-0 items-start gap-2 sm:items-center">
          <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-swiss-red sm:mt-0" />
          <div className="min-w-0">
            <h2 className="font-display text-sm font-bold uppercase tracking-[0.14em]">
              Custody Storage Locations (Staff View)
            </h2>
            <p className="font-mono text-[11px] text-swiss-muted">
              Active storage vaults &amp; intake desks available for found item assignment ({locations.length})
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => void loadLocations()}
          className="inline-flex min-h-[40px] items-center gap-2 border border-swiss-black px-3.5 py-2 font-display text-xs font-semibold uppercase tracking-[0.12em] text-swiss-black hover:bg-swiss-surface disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {error && <AlertBanner variant="error" message={error} />}

      {/* Mobile cards */}
      <div className="space-y-3 md:hidden">
        {loading ? (
          <p className="border border-swiss-line bg-swiss-surface p-4 font-mono text-xs text-swiss-muted">
            Loading storage locations...
          </p>
        ) : locations.length === 0 ? (
          <p className="border border-swiss-line bg-swiss-surface p-4 font-mono text-xs text-swiss-muted">
            No active storage locations available. Contact an Administrator.
          </p>
        ) : (
          locations.map((loc) => (
            <article
              key={loc.id}
              className="space-y-2 border border-swiss-black bg-swiss-surface p-4 text-sm"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-mono text-xs font-bold text-swiss-red">{loc.code}</p>
                  <p className="font-medium text-swiss-black">{loc.name}</p>
                  <p className="font-mono text-xs text-swiss-muted">{loc.building}</p>
                </div>
                <span className="shrink-0 border border-swiss-black bg-white px-2 py-0.5 font-mono text-[10px] font-bold uppercase">
                  {loc.is_active ? 'Active' : 'Inactive'}
                </span>
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-swiss-line pt-2 font-mono text-xs text-swiss-muted">
                <span>Zone: {loc.floor_or_zone ?? '—'}</span>
                <span>Capacity: {loc.capacity ?? '—'}</span>
              </div>
            </article>
          ))
        )}
      </div>

      {/* Desktop/Tablet table */}
      <div className="hidden w-full min-w-0 overflow-x-auto border border-swiss-black md:block">
        <table className="min-w-full divide-y divide-swiss-black text-left text-sm">
          <thead className="bg-swiss-surface font-mono text-[11px] uppercase tracking-wider text-swiss-black">
            <tr>
              <th className="px-4 py-3">Code</th>
              <th className="px-4 py-3">Name &amp; Building</th>
              <th className="px-4 py-3">Floor / Zone</th>
              <th className="px-4 py-3">Capacity</th>
              <th className="px-4 py-3">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-swiss-line bg-white">
            {loading ? (
              <tr>
                <td colSpan={5} className="px-4 py-6 font-mono text-xs text-swiss-muted">
                  Loading storage locations...
                </td>
              </tr>
            ) : locations.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-6 font-mono text-xs text-swiss-muted">
                  No active storage locations available. Contact an Administrator.
                </td>
              </tr>
            ) : (
              locations.map((loc) => (
                <tr key={loc.id}>
                  <td className="px-4 py-3 font-mono text-xs font-bold text-swiss-red">
                    {loc.code}
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-medium text-swiss-black">{loc.name}</p>
                    <p className="font-mono text-xs text-swiss-muted">{loc.building}</p>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-swiss-black">
                    {loc.floor_or_zone ?? '—'}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-swiss-black">
                    {loc.capacity ?? '—'}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs uppercase text-swiss-black">
                    {loc.is_active ? 'Active' : 'Inactive'}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
