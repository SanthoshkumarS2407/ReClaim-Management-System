import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, MapPin, Plus, RefreshCw } from 'lucide-react';
import { useAuth } from '../../context/useAuth';
import { extractApiErrorMessage } from '../../lib/api';
import {
  createStorageLocation,
  fetchStorageLocations,
  updateStorageLocation,
} from '../../lib/foundItemsApi';
import { isDemoProfile } from '../../types/auth';
import { StorageLocation } from '../../types/foundItems';
import { AlertBanner } from '../ui/AlertBanner';

export function StorageLocationsManager() {
  const { profile } = useAuth();
  const isDemoSession = isDemoProfile(profile);
  const [locations, setLocations] = useState<StorageLocation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<{
    variant: 'success' | 'error';
    message: string;
  } | null>(null);
  const [showForm, setShowForm] = useState(false);

  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [building, setBuilding] = useState('');
  const [floorOrZone, setFloorOrZone] = useState('');
  const [capacity, setCapacity] = useState('');
  const [creating, setCreating] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const submitLockRef = useRef(false);

  const loadLocations = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchStorageLocations(true);
      setLocations(data);
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Unable to load storage locations.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const data = await fetchStorageLocations(true);
        if (active) {
          setLocations(data);
          setError(null);
        }
      } catch (err) {
        if (active) {
          setError(extractApiErrorMessage(err, 'Unable to load storage locations.'));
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

  const handleCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitLockRef.current) return;

    setBanner(null);
    if (code.trim().length < 2 || name.trim().length < 2 || building.trim().length < 2) {
      setBanner({
        variant: 'error',
        message: 'Code, Name, and Building are required (at least 2 characters each).',
      });
      return;
    }

    const parsedCapacity =
      capacity.trim() === '' ? null : Number.parseInt(capacity.trim(), 10);
    if (
      parsedCapacity !== null &&
      (!Number.isInteger(parsedCapacity) || parsedCapacity < 0)
    ) {
      setBanner({
        variant: 'error',
        message: 'Capacity must be a non-negative whole number.',
      });
      return;
    }

    submitLockRef.current = true;
    setCreating(true);
    try {
      const created = await createStorageLocation({
        code: code.trim(),
        name: name.trim(),
        building: building.trim(),
        floorOrZone: floorOrZone.trim() || undefined,
        capacity: parsedCapacity,
      });
      setLocations((prev) => [...prev, created]);
      setCode('');
      setName('');
      setBuilding('');
      setFloorOrZone('');
      setCapacity('');
      setShowForm(false);
      setBanner({
        variant: 'success',
        message: `Storage location ${created.code} (${created.name}) created.`,
      });
    } catch (err) {
      setBanner({
        variant: 'error',
        message: extractApiErrorMessage(err, 'Failed to create storage location.'),
      });
    } finally {
      submitLockRef.current = false;
      setCreating(false);
    }
  };

  const handleToggleActive = async (loc: StorageLocation) => {
    setBanner(null);
    setTogglingId(loc.id);
    try {
      const updated = await updateStorageLocation(loc.id, {
        isActive: !loc.is_active,
      });
      setLocations((prev) => prev.map((row) => (row.id === updated.id ? updated : row)));
      setBanner({
        variant: 'success',
        message: `${updated.code} is now ${updated.is_active ? 'active' : 'inactive'}.`,
      });
    } catch (err) {
      setBanner({
        variant: 'error',
        message: extractApiErrorMessage(err, 'Failed to update storage location.'),
      });
    } finally {
      setTogglingId(null);
    }
  };

  return (
    <section className="min-w-0 space-y-6 border border-swiss-black bg-white p-4 sm:p-6">
      <div className="flex flex-col gap-4 border-b border-swiss-line pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <MapPin className="h-4 w-4 shrink-0 text-swiss-red" />
          <h2 className="font-display text-sm font-bold uppercase tracking-[0.14em]">
            Storage Locations
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={() => void loadLocations()}
            disabled={loading}
            className="inline-flex min-h-[40px] items-center gap-2 border border-swiss-black px-3.5 py-2 font-display text-xs font-semibold uppercase tracking-[0.12em] text-swiss-black hover:bg-swiss-surface"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            disabled={isDemoSession}
            title={
              isDemoSession
                ? 'Disabled in Demo Sandbox mode'
                : 'Add storage location'
            }
            onClick={() => setShowForm((prev) => !prev)}
            className="inline-flex min-h-[40px] items-center gap-2 bg-swiss-black px-4 py-2 font-display text-xs font-semibold uppercase tracking-[0.12em] text-white hover:bg-swiss-red disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{showForm ? 'Close Form' : 'Add Storage Location'}</span>
          </button>
        </div>
      </div>

      {isDemoSession && (
        <AlertBanner
          variant="info"
          message="Demo Sandbox restriction: Only demo storage locations (DEMO-*) are visible. Creating or modifying storage locations is blocked."
        />
      )}

      {error && <AlertBanner variant="error" message={error} />}
      {banner && <AlertBanner variant={banner.variant} message={banner.message} />}

      {showForm && (
        <form
          onSubmit={(e) => void handleCreate(e)}
          className="grid grid-cols-1 gap-3 border border-swiss-black bg-swiss-surface p-4 sm:grid-cols-2 sm:gap-4 sm:p-5 xl:grid-cols-5"
          noValidate
        >
          <input
            type="text"
            value={code}
            disabled={creating}
            onChange={(e) => setCode(e.target.value)}
            placeholder="Code (e.g. VAULT-A1)"
            aria-label="Location code"
            className="w-full border border-swiss-black bg-white px-3 py-2 text-sm focus:border-swiss-red focus:outline-none"
          />
          <input
            type="text"
            value={name}
            disabled={creating}
            onChange={(e) => setName(e.target.value)}
            placeholder="Name (e.g. Main Locker)"
            aria-label="Location name"
            className="w-full border border-swiss-black bg-white px-3 py-2 text-sm focus:border-swiss-red focus:outline-none"
          />
          <input
            type="text"
            value={building}
            disabled={creating}
            onChange={(e) => setBuilding(e.target.value)}
            placeholder="Building (e.g. Admin Block)"
            aria-label="Building"
            className="w-full border border-swiss-black bg-white px-3 py-2 text-sm focus:border-swiss-red focus:outline-none"
          />
          <input
            type="text"
            value={floorOrZone}
            disabled={creating}
            onChange={(e) => setFloorOrZone(e.target.value)}
            placeholder="Floor / Zone (Optional)"
            aria-label="Floor or zone"
            className="w-full border border-swiss-black bg-white px-3 py-2 text-sm focus:border-swiss-red focus:outline-none"
          />
          <div className="flex flex-col gap-2 sm:col-span-2 sm:flex-row xl:col-span-1">
            <input
              type="number"
              min={0}
              value={capacity}
              disabled={creating}
              onChange={(e) => setCapacity(e.target.value)}
              placeholder="Cap."
              aria-label="Capacity"
              className="w-full border border-swiss-black bg-white px-3 py-2 text-sm focus:border-swiss-red focus:outline-none sm:w-24"
            />
            <button
              type="submit"
              disabled={creating}
              className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 bg-swiss-red px-4 py-2 font-display text-xs font-semibold uppercase tracking-[0.12em] text-white hover:bg-swiss-red-dark disabled:opacity-60"
            >
              {creating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>Save</span>
            </button>
          </div>
        </form>
      )}

      {/* Mobile card view */}
      <div className="space-y-3 md:hidden">
        {loading ? (
          <p className="border border-swiss-line bg-swiss-surface p-4 font-mono text-xs text-swiss-muted">
            Loading storage locations...
          </p>
        ) : locations.length === 0 ? (
          <p className="border border-swiss-line bg-swiss-surface p-4 font-mono text-xs text-swiss-muted">
            No storage locations configured yet.
          </p>
        ) : (
          locations.map((loc) => (
            <article
              key={loc.id}
              className="space-y-3 border border-swiss-black bg-swiss-surface p-4 text-sm"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-mono text-xs font-bold text-swiss-red">{loc.code}</p>
                  <p className="font-medium text-swiss-black">{loc.name}</p>
                  <p className="font-mono text-xs text-swiss-muted">
                    {loc.building}
                    {loc.floor_or_zone ? ` · ${loc.floor_or_zone}` : ''}
                  </p>
                </div>
                <span className="shrink-0 border border-swiss-black bg-white px-2 py-0.5 font-mono text-[10px] font-bold uppercase">
                  {loc.is_active ? 'Active' : 'Inactive'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3 border-t border-swiss-line pt-2.5">
                <span className="font-mono text-xs text-swiss-muted">
                  Capacity: <strong className="text-swiss-black">{loc.capacity ?? '—'}</strong>
                </span>
                <button
                  type="button"
                  disabled={togglingId === loc.id || isDemoSession}
                  onClick={() => void handleToggleActive(loc)}
                  className="min-h-[38px] border border-swiss-black bg-white px-3 py-1 font-mono text-xs uppercase hover:bg-swiss-surface disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {loc.is_active ? 'Deactivate' : 'Activate'}
                </button>
              </div>
            </article>
          ))
        )}
      </div>

      {/* Desktop/Tablet table view */}
      <div className="hidden w-full min-w-0 overflow-x-auto border border-swiss-black md:block">
        <table className="min-w-full divide-y divide-swiss-black text-left text-sm">
          <thead className="bg-swiss-surface font-mono text-[11px] uppercase tracking-wider text-swiss-black">
            <tr>
              <th className="px-4 py-3">Code</th>
              <th className="px-4 py-3">Name &amp; Building</th>
              <th className="px-4 py-3">Capacity</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Action</th>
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
                  No storage locations configured yet.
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
                    <p className="font-mono text-xs text-swiss-muted">
                      {loc.building}
                      {loc.floor_or_zone ? ` · ${loc.floor_or_zone}` : ''}
                    </p>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-swiss-black">
                    {loc.capacity ?? '—'}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs uppercase">
                    {loc.is_active ? 'Active' : 'Inactive'}
                  </td>
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      disabled={togglingId === loc.id || isDemoSession}
                      onClick={() => void handleToggleActive(loc)}
                      className="border border-swiss-black px-3 py-1 font-mono text-xs uppercase hover:bg-swiss-surface disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {loc.is_active ? 'Deactivate' : 'Activate'}
                    </button>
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
