import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Compass, Loader2, Save } from 'lucide-react';
import { DEFAULT_COUNTRY, DEFAULT_STATE } from '../../data/locations';
import { extractApiErrorMessage } from '../../lib/api';
import {
  fetchPreferredLocation,
  savePreferredLocation,
} from '../../lib/locationApi';
import {
  LocationSelectionValue,
  PreferredUserLocation,
} from '../../types/location';
import { LocationPickerWidget } from '../map/LocationPickerWidget';
import { AlertBanner } from '../ui/AlertBanner';

const RADIUS_PRESETS = [1, 5, 10, 25];

export function UserLocationPage() {
  const [savedLocation, setSavedLocation] = useState<PreferredUserLocation | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [selection, setSelection] = useState<LocationSelectionValue>({
    latitude: null,
    longitude: null,
    locationAddress: '',
    city: '',
    area: '',
    state: DEFAULT_STATE,
    country: DEFAULT_COUNTRY,
    landmark: '',
    pincode: '',
    locationSource: null,
  });
  const [radiusKm, setRadiusKm] = useState<number>(10);
  const [customRadiusInput, setCustomRadiusInput] = useState<string>('10');

  useEffect(() => {
    let active = true;
    const loadSaved = async () => {
      try {
        const loc = await fetchPreferredLocation();
        if (!active) return;
        setSavedLocation(loc);
        if (loc) {
          setSelection({
            latitude: loc.latitude,
            longitude: loc.longitude,
            locationAddress: loc.address,
            city: loc.city ?? '',
            area: loc.area ?? '',
            state: loc.state ?? DEFAULT_STATE,
            country: loc.country ?? DEFAULT_COUNTRY,
            landmark: loc.landmark ?? '',
            pincode: loc.pincode ?? '',
            locationSource: 'MAP_PICKER',
          });
          setRadiusKm(loc.radiusKm);
          setCustomRadiusInput(String(loc.radiusKm));
        }
      } catch (err) {
        if (active) {
          setError(
            extractApiErrorMessage(err, 'Unable to load your saved search location.'),
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };
    void loadSaved();
    return () => {
      active = false;
    };
  }, []);

  const handleSaveLocation = async () => {
    setError(null);
    setSuccess(null);

    if (
      typeof selection.latitude !== 'number' ||
      typeof selection.longitude !== 'number'
    ) {
      setError(
        'Please select a location using GPS, address/pincode search, or clicking on the map first.',
      );
      return;
    }

    const parsedRadius = Number(customRadiusInput);
    if (!Number.isFinite(parsedRadius) || parsedRadius < 0.1 || parsedRadius > 500) {
      setError('Preferred search radius must be between 0.1 km and 500 km.');
      return;
    }

    setSaving(true);
    try {
      const result = await savePreferredLocation({
        latitude: selection.latitude,
        longitude: selection.longitude,
        address: selection.locationAddress || undefined,
        city: selection.city || null,
        area: selection.area || null,
        state: selection.state || null,
        country: selection.country || DEFAULT_COUNTRY,
        landmark: selection.landmark || null,
        pincode: selection.pincode || null,
        radiusKm: parsedRadius,
      });
      setSavedLocation(result.location);
      setRadiusKm(result.location.radiusKm);
      setSuccess(
        `Preferred search location saved (${result.location.address} · ${result.location.radiusKm} km radius). Nearby Lost & Found discovery is now tuned to this area.`,
      );
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to save preferred location.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-w-0 space-y-6">
      <section className="min-w-0 space-y-5 border border-swiss-black bg-white p-4 sm:p-6">
        <div className="flex flex-col gap-3 border-b border-swiss-line pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Compass className="h-4 w-4 shrink-0 text-swiss-red" />
              <h2 className="font-display text-sm font-bold uppercase tracking-[0.14em] text-swiss-black">
                My Search Location &amp; Coverage Radius
              </h2>
            </div>
            <p className="mt-0.5 font-mono text-[11px] text-swiss-muted">
              Set your preferred area using browser GPS, address/pincode lookup, or interactive map selection.
            </p>
          </div>

          <Link
            to="/dashboard/user/nearby"
            className="inline-flex min-h-[40px] w-full shrink-0 items-center justify-center gap-2 border border-swiss-black bg-white px-4 py-2 font-display text-xs font-semibold uppercase tracking-[0.12em] text-swiss-black hover:bg-swiss-black hover:text-white sm:w-auto"
          >
            <span>Explore Nearby Items</span>
            <ArrowRight className="h-3.5 w-3.5 text-swiss-red" />
          </Link>
        </div>

        {loading ? (
          <div className="flex items-center gap-2 border border-swiss-line bg-swiss-surface p-4 font-mono text-xs text-swiss-muted">
            <Loader2 className="h-4 w-4 animate-spin text-swiss-red" />
            <span>Loading saved location preferences...</span>
          </div>
        ) : savedLocation ? (
          <div className="flex flex-col gap-3 border border-swiss-black bg-swiss-surface p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase text-swiss-red">
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Saved Preferred Location</span>
              </div>
              <p className="break-words font-display text-sm font-bold text-swiss-black">
                {savedLocation.address}
              </p>
              <p className="font-mono text-[11px] text-swiss-muted">
                {[savedLocation.area, savedLocation.city, savedLocation.pincode]
                  .filter(Boolean)
                  .join(', ') || 'Coordinates saved'}{' '}
                · {savedLocation.latitude.toFixed(5)}, {savedLocation.longitude.toFixed(5)} · Default Radius: {savedLocation.radiusKm} km
              </p>
            </div>
            <span className="shrink-0 font-mono text-[10px] uppercase text-swiss-muted">
              Updated {new Date(savedLocation.updatedAt).toLocaleString()}
            </span>
          </div>
        ) : (
          <AlertBanner
            variant="info"
            message="No preferred location saved yet. Choose a location below via GPS, address search, or map click and click Save Location."
          />
        )}

        {error && <AlertBanner variant="error" message={error} />}
        {success && <AlertBanner variant="success" message={success} />}

        <LocationPickerWidget
          value={selection}
          onChange={setSelection}
          radiusKm={radiusKm}
          heightClassName="h-72 sm:h-80 lg:h-96"
          disabled={saving}
        />

        <div className="grid grid-cols-1 gap-4 border border-swiss-black bg-white p-4 lg:grid-cols-12 lg:items-end">
          <div className="space-y-2 lg:col-span-6">
            <span className="block font-display text-xs font-semibold uppercase tracking-[0.14em] text-swiss-black">
              Default Nearby Radius
            </span>
            <div className="flex flex-wrap gap-2">
              {RADIUS_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setRadiusKm(preset);
                    setCustomRadiusInput(String(preset));
                  }}
                  className={`min-h-[38px] border px-3 py-1.5 font-mono text-xs uppercase ${
                    radiusKm === preset
                      ? 'border-swiss-red bg-swiss-red text-white'
                      : 'border-swiss-black bg-white text-swiss-black hover:bg-swiss-surface'
                  }`}
                >
                  {preset} km
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5 lg:col-span-3">
            <label
              htmlFor="preferred-custom-radius"
              className="block font-display text-xs font-semibold uppercase tracking-[0.14em] text-swiss-black"
            >
              Custom Radius (km)
            </label>
            <input
              id="preferred-custom-radius"
              type="number"
              min={0.1}
              max={500}
              step={0.5}
              value={customRadiusInput}
              onChange={(e) => {
                setCustomRadiusInput(e.target.value);
                const val = Number(e.target.value);
                if (Number.isFinite(val) && val >= 0.1 && val <= 500) {
                  setRadiusKm(val);
                }
              }}
              className="w-full border border-swiss-black bg-white px-3 py-2 font-mono text-sm focus:border-swiss-red focus:outline-none"
            />
          </div>

          <div className="lg:col-span-3">
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveLocation()}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 bg-swiss-red px-5 py-2.5 font-display text-xs font-semibold uppercase tracking-[0.14em] text-white hover:bg-swiss-red-dark disabled:opacity-60"
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              <span>{saving ? 'Saving Location...' : 'Save Location'}</span>
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
