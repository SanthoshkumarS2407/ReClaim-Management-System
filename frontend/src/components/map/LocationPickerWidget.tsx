import { useState } from 'react';
import {
  Crosshair,
  Loader2,
  MapPin,
  Navigation,
  Search,
  Trash2,
} from 'lucide-react';
import {
  CityPreset,
  DEFAULT_COUNTRY,
  DEFAULT_STATE,
  INDIAN_STATES,
} from '../../data/locations';
import { extractApiErrorMessage } from '../../lib/api';
import {
  reverseGeocodePin,
  searchAddressLocations,
} from '../../lib/locationApi';
import {
  GeocodedPlace,
  LocationSelectionValue,
} from '../../types/location';
import { AlertBanner } from '../ui/AlertBanner';
import { CityCombobox } from './CityCombobox';
import { LeafletMap } from './LeafletMap';

interface LocationPickerWidgetProps {
  value: LocationSelectionValue;
  onChange: (next: LocationSelectionValue) => void;
  title?: string;
  subtitle?: string;
  radiusKm?: number | null;
  heightClassName?: string;
  allowClear?: boolean;
  onClear?: () => void;
  disabled?: boolean;
  showStructuredFields?: boolean;
}

export function LocationPickerWidget({
  value,
  onChange,
  title = 'Interactive Map & Location Details',
  subtitle = 'Use GPS, search city/area/pincode, select Tamil Nadu city, fill address fields, or drop a pin on OpenStreetMap.',
  radiusKm = null,
  heightClassName = 'h-64 sm:h-72',
  allowClear = false,
  onClear,
  disabled = false,
  showStructuredFields = true,
}: LocationPickerWidgetProps) {
  const [searchText, setSearchText] = useState('');
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<GeocodedPlace[]>([]);
  const [locatingGps, setLocatingGps] = useState(false);
  const [reversing, setReversing] = useState(false);
  const [coordDraft, setCoordDraft] = useState<{
    lat: string | null;
    lng: string | null;
  }>({ lat: null, lng: null });
  const [statusMessage, setStatusMessage] = useState<{
    variant: 'error' | 'info' | 'success';
    text: string;
  } | null>(null);

  const hasCoords =
    typeof value.latitude === 'number' &&
    typeof value.longitude === 'number';

  const latDisplay =
    coordDraft.lat !== null
      ? coordDraft.lat
      : typeof value.latitude === 'number'
        ? String(value.latitude)
        : '';
  const lngDisplay =
    coordDraft.lng !== null
      ? coordDraft.lng
      : typeof value.longitude === 'number'
        ? String(value.longitude)
        : '';

  const commitCoordEdit = (nextLatText: string, nextLngText: string) => {
    setCoordDraft({ lat: nextLatText, lng: nextLngText });
    const trimmedLat = nextLatText.trim();
    const trimmedLng = nextLngText.trim();
    if (!trimmedLat && !trimmedLng) {
      onChange({ ...value, latitude: null, longitude: null });
      return;
    }
    const parsedLat = Number(trimmedLat);
    const parsedLng = Number(trimmedLng);
    if (
      trimmedLat !== '' &&
      trimmedLng !== '' &&
      Number.isFinite(parsedLat) &&
      Number.isFinite(parsedLng) &&
      parsedLat >= -90 &&
      parsedLat <= 90 &&
      parsedLng >= -180 &&
      parsedLng <= 180
    ) {
      onChange({
        ...value,
        latitude: Math.round(parsedLat * 1_000_000) / 1_000_000,
        longitude: Math.round(parsedLng * 1_000_000) / 1_000_000,
        locationSource: 'MANUAL',
      });
    }
  };

  const handleUseCurrentGps = () => {
    if (disabled || locatingGps) return;
    setStatusMessage(null);

    if (!('geolocation' in navigator)) {
      setStatusMessage({
        variant: 'error',
        text: 'Browser geolocation is not supported here. Search a city/address or click the map below to set a pin.',
      });
      return;
    }

    setLocatingGps(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = Math.round(position.coords.latitude * 1_000_000) / 1_000_000;
        const lng = Math.round(position.coords.longitude * 1_000_000) / 1_000_000;
        setCoordDraft({ lat: null, lng: null });
        setReversing(true);
        void reverseGeocodePin(lat, lng)
          .then((place) => {
            onChange({
              latitude: lat,
              longitude: lng,
              locationAddress: place.street || place.address || value.locationAddress,
              city: place.city || value.city,
              area: place.area || value.area,
              state: place.state || value.state || DEFAULT_STATE,
              country: place.country || value.country || DEFAULT_COUNTRY,
              landmark: place.landmark || value.landmark,
              pincode: place.pincode || value.pincode,
              locationSource: 'GPS',
            });
            setStatusMessage({
              variant: 'success',
              text: `GPS position locked (${lat.toFixed(5)}, ${lng.toFixed(5)}). Address fields populated; drag the map marker anytime to fine-tune.`,
            });
          })
          .catch(() => {
            onChange({
              ...value,
              latitude: lat,
              longitude: lng,
              locationAddress:
                value.locationAddress ||
                `GPS Location (${lat.toFixed(5)}, ${lng.toFixed(5)})`,
              locationSource: 'GPS',
            });
            setStatusMessage({
              variant: 'success',
              text: `GPS coordinates locked (${lat.toFixed(5)}, ${lng.toFixed(5)}).`,
            });
          })
          .finally(() => {
            setReversing(false);
            setLocatingGps(false);
          });
      },
      (geoError) => {
        setLocatingGps(false);
        if (geoError.code === geoError.PERMISSION_DENIED) {
          setStatusMessage({
            variant: 'error',
            text: 'GPS permission was denied. Select your city, enter street/area details manually, or click anywhere on the map below.',
          });
        } else if (geoError.code === geoError.TIMEOUT) {
          setStatusMessage({
            variant: 'error',
            text: 'GPS request timed out. Use address search or click the map below to choose your location manually.',
          });
        } else {
          setStatusMessage({
            variant: 'error',
            text: 'Unable to determine current GPS position. Enter your address manually or drop a pin directly on the map.',
          });
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  };

  const runAddressLookup = async (rawQuery: string) => {
    if (disabled || searching) return;
    if (rawQuery.trim().length < 2) {
      setStatusMessage({
        variant: 'error',
        text: 'Enter at least 2 characters (city, area, street, landmark, or pincode).',
      });
      return;
    }

    setSearching(true);
    setStatusMessage(null);
    try {
      const places = await searchAddressLocations(rawQuery);
      setResults(places);
      if (places.length === 0) {
        setStatusMessage({
          variant: 'info',
          text: `No map results matched "${rawQuery.trim()}". Select a Tamil Nadu city or click directly on the map.`,
        });
      }
    } catch (err) {
      setStatusMessage({
        variant: 'error',
        text: extractApiErrorMessage(
          err,
          'Address lookup failed. Click anywhere on the map to place a pin manually.',
        ),
      });
    } finally {
      setSearching(false);
    }
  };

  const handleLocateStructuredFields = () => {
    const queryParts = [
      value.landmark,
      value.locationAddress,
      value.area,
      value.city,
      value.state,
      value.pincode,
      value.country || DEFAULT_COUNTRY,
    ]
      .map((s) => s.trim())
      .filter(Boolean);

    if (queryParts.length === 0) {
      setStatusMessage({
        variant: 'error',
        text: 'Enter a city, area, landmark, street, or pincode first to locate it on the map.',
      });
      return;
    }

    const q = queryParts.join(', ');
    setSearchText(q);
    void runAddressLookup(q);
  };

  const handleSelectPlace = (place: GeocodedPlace) => {
    setResults([]);
    setCoordDraft({ lat: null, lng: null });
    setSearchText(place.address);
    onChange({
      latitude: place.latitude,
      longitude: place.longitude,
      locationAddress: place.street || place.address,
      city: place.city || value.city,
      area: place.area || value.area,
      state: place.state || value.state || DEFAULT_STATE,
      country: place.country || value.country || DEFAULT_COUNTRY,
      landmark: place.landmark || value.landmark,
      pincode: place.pincode || value.pincode,
      locationSource: 'ADDRESS_SEARCH',
    });
    setStatusMessage({
      variant: 'success',
      text: `Selected "${place.address}". Drag the pin on the map anytime to refine exact coordinates.`,
    });
  };

  const handleCitySelect = (cityName: string, preset?: CityPreset) => {
    if (preset) {
      setCoordDraft({ lat: null, lng: null });
      onChange({
        ...value,
        city: preset.name,
        state: preset.state,
        country: preset.country,
        latitude: preset.lat,
        longitude: preset.lng,
        locationSource: 'ADDRESS_SEARCH',
      });
      setStatusMessage({
        variant: 'success',
        text: `Map centered on ${preset.name}, ${preset.state} (${preset.lat.toFixed(4)}, ${preset.lng.toFixed(4)}). Refine with Area/Landmark or click the map.`,
      });
    } else {
      onChange({
        ...value,
        city: cityName,
        locationSource: value.locationSource ?? 'MANUAL',
      });
    }
  };

  const handleMapPinPick = (lat: number, lng: number) => {
    if (disabled) return;
    setCoordDraft({ lat: null, lng: null });
    setStatusMessage(null);
    setReversing(true);
    onChange({
      ...value,
      latitude: lat,
      longitude: lng,
      locationSource: 'MAP_PICKER',
    });

    void reverseGeocodePin(lat, lng)
      .then((place) => {
        onChange({
          latitude: lat,
          longitude: lng,
          locationAddress: place.street || place.address || value.locationAddress,
          city: place.city || value.city,
          area: place.area || value.area,
          state: place.state || value.state || DEFAULT_STATE,
          country: place.country || value.country || DEFAULT_COUNTRY,
          landmark: place.landmark || value.landmark,
          pincode: place.pincode || value.pincode,
          locationSource: 'MAP_PICKER',
        });
      })
      .catch(() => {
        onChange({
          ...value,
          latitude: lat,
          longitude: lng,
          locationAddress:
            value.locationAddress || `Pinned (${lat.toFixed(5)}, ${lng.toFixed(5)})`,
          locationSource: 'MAP_PICKER',
        });
      })
      .finally(() => {
        setReversing(false);
      });
  };

  return (
    <div className="min-w-0 space-y-4 border border-swiss-black bg-swiss-surface p-3.5 sm:p-4">
      <div className="flex flex-col gap-2 border-b border-swiss-line pb-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <MapPin className="h-4 w-4 shrink-0 text-swiss-red" />
            <h3 className="font-display text-xs font-bold uppercase tracking-[0.14em] text-swiss-black">
              {title}
            </h3>
          </div>
          <p className="mt-0.5 font-mono text-[11px] text-swiss-muted">{subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={disabled || locatingGps}
            onClick={handleUseCurrentGps}
            className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 border border-swiss-black bg-white px-3 py-1.5 font-display text-xs font-semibold uppercase tracking-[0.1em] text-swiss-black hover:bg-swiss-black hover:text-white disabled:opacity-60 sm:w-auto"
          >
            {locatingGps ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Crosshair className="h-3.5 w-3.5 text-swiss-red" />
            )}
            <span>{locatingGps ? 'Locating GPS...' : 'Use Current Location'}</span>
          </button>

          {allowClear && hasCoords && onClear && (
            <button
              type="button"
              disabled={disabled}
              onClick={() => {
                setCoordDraft({ lat: null, lng: null });
                onClear();
              }}
              className="inline-flex min-h-[40px] items-center gap-1 border border-swiss-red bg-white px-3 py-1.5 font-mono text-xs uppercase text-swiss-red hover:bg-swiss-red hover:text-white disabled:opacity-60"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Clear Pin</span>
            </button>
          )}
        </div>
      </div>

      {statusMessage && (
        <AlertBanner variant={statusMessage.variant} message={statusMessage.text} />
      )}

      {showStructuredFields && (
        <div className="grid grid-cols-1 gap-3 border border-swiss-line bg-white p-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1">
            <label
              htmlFor="loc-country"
              className="block font-mono text-[10px] font-bold uppercase text-swiss-muted"
            >
              Country
            </label>
            <input
              id="loc-country"
              type="text"
              disabled={disabled}
              value={value.country}
              onChange={(e) =>
                onChange({ ...value, country: e.target.value })
              }
              placeholder="India"
              className="w-full border border-swiss-black bg-white px-3 py-2 text-sm focus:border-swiss-red focus:outline-none disabled:bg-swiss-surface"
            />
          </div>

          <div className="space-y-1">
            <label
              htmlFor="loc-state"
              className="block font-mono text-[10px] font-bold uppercase text-swiss-muted"
            >
              State
            </label>
            <select
              id="loc-state"
              disabled={disabled}
              value={
                INDIAN_STATES.includes(value.state) ? value.state : 'Other'
              }
              onChange={(e) =>
                onChange({
                  ...value,
                  state: e.target.value === 'Other' ? '' : e.target.value,
                })
              }
              className="w-full border border-swiss-black bg-white px-3 py-2 text-sm focus:border-swiss-red focus:outline-none disabled:bg-swiss-surface"
            >
              {INDIAN_STATES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1 sm:col-span-2 lg:col-span-2">
            <label
              htmlFor="loc-city"
              className="block font-mono text-[10px] font-bold uppercase text-swiss-muted"
            >
              City (Tamil Nadu Cities &amp; Manual Entry)
            </label>
            <CityCombobox
              id="loc-city"
              disabled={disabled}
              value={value.city}
              onChange={handleCitySelect}
              placeholder="Select Salem, Chennai, Coimbatore, Madurai... or type any city"
            />
          </div>

          <div className="space-y-1">
            <label
              htmlFor="loc-area"
              className="block font-mono text-[10px] font-bold uppercase text-swiss-muted"
            >
              Area / Locality
            </label>
            <input
              id="loc-area"
              type="text"
              disabled={disabled}
              value={value.area}
              onChange={(e) => onChange({ ...value, area: e.target.value })}
              placeholder="e.g., Fairlands, T. Nagar, RS Puram"
              className="w-full border border-swiss-black bg-white px-3 py-2 text-sm focus:border-swiss-red focus:outline-none disabled:bg-swiss-surface"
            />
          </div>

          <div className="space-y-1">
            <label
              htmlFor="loc-street"
              className="block font-mono text-[10px] font-bold uppercase text-swiss-muted"
            >
              Street / Address
            </label>
            <input
              id="loc-street"
              type="text"
              disabled={disabled}
              value={value.locationAddress}
              onChange={(e) =>
                onChange({ ...value, locationAddress: e.target.value })
              }
              placeholder="e.g., Omalur Main Rd, 2nd Cross"
              className="w-full border border-swiss-black bg-white px-3 py-2 text-sm focus:border-swiss-red focus:outline-none disabled:bg-swiss-surface"
            />
          </div>

          <div className="space-y-1">
            <label
              htmlFor="loc-landmark"
              className="block font-mono text-[10px] font-bold uppercase text-swiss-muted"
            >
              Nearby Landmark
            </label>
            <input
              id="loc-landmark"
              type="text"
              disabled={disabled}
              value={value.landmark}
              onChange={(e) => onChange({ ...value, landmark: e.target.value })}
              placeholder="e.g., Near Central Bus Stand"
              className="w-full border border-swiss-black bg-white px-3 py-2 text-sm focus:border-swiss-red focus:outline-none disabled:bg-swiss-surface"
            />
          </div>

          <div className="space-y-1">
            <label
              htmlFor="loc-pincode"
              className="block font-mono text-[10px] font-bold uppercase text-swiss-muted"
            >
              Pincode
            </label>
            <input
              id="loc-pincode"
              type="text"
              disabled={disabled}
              value={value.pincode}
              onChange={(e) => onChange({ ...value, pincode: e.target.value })}
              placeholder="e.g., 636016"
              className="w-full border border-swiss-black bg-white px-3 py-2 font-mono text-sm focus:border-swiss-red focus:outline-none disabled:bg-swiss-surface"
            />
          </div>

          <div className="space-y-1">
            <label
              htmlFor="loc-latitude"
              className="block font-mono text-[10px] font-bold uppercase text-swiss-muted"
            >
              Latitude
            </label>
            <input
              id="loc-latitude"
              type="text"
              inputMode="decimal"
              disabled={disabled}
              value={latDisplay}
              onChange={(e) => commitCoordEdit(e.target.value, lngDisplay)}
              placeholder="e.g., 11.6643"
              className="w-full border border-swiss-black bg-white px-3 py-2 font-mono text-xs text-swiss-red focus:border-swiss-red focus:outline-none disabled:bg-swiss-surface"
            />
          </div>

          <div className="space-y-1">
            <label
              htmlFor="loc-longitude"
              className="block font-mono text-[10px] font-bold uppercase text-swiss-muted"
            >
              Longitude
            </label>
            <input
              id="loc-longitude"
              type="text"
              inputMode="decimal"
              disabled={disabled}
              value={lngDisplay}
              onChange={(e) => commitCoordEdit(latDisplay, e.target.value)}
              placeholder="e.g., 78.1460"
              className="w-full border border-swiss-black bg-white px-3 py-2 font-mono text-xs text-swiss-red focus:border-swiss-red focus:outline-none disabled:bg-swiss-surface"
            />
          </div>

          <div className="flex items-end sm:col-span-2">
            <button
              type="button"
              disabled={disabled || searching}
              onClick={handleLocateStructuredFields}
              className="inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 border border-swiss-black bg-swiss-surface px-3 py-2 font-mono text-xs uppercase text-swiss-black hover:bg-swiss-black hover:text-white disabled:opacity-60"
            >
              <Navigation className="h-3.5 w-3.5 text-swiss-red" />
              <span>Preview Above Address on Map</span>
            </button>
          </div>
        </div>
      )}

      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-swiss-muted" />
          <input
            type="text"
            disabled={disabled}
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void runAddressLookup(searchText);
              }
            }}
            placeholder="Search city, area, street, landmark, or pincode on map..."
            aria-label="Search city, area, or address"
            className="w-full border border-swiss-black bg-white py-2.5 pl-9 pr-3 text-sm focus:border-swiss-red focus:outline-none disabled:bg-swiss-surface"
          />
        </div>

        <button
          type="button"
          disabled={disabled || searching}
          onClick={() => void runAddressLookup(searchText)}
          className="inline-flex min-h-[42px] w-full shrink-0 items-center justify-center gap-1.5 bg-swiss-black px-4 py-2 font-display text-xs font-semibold uppercase tracking-[0.12em] text-white hover:bg-swiss-red disabled:opacity-60 sm:w-auto"
        >
          {searching ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Search className="h-3.5 w-3.5" />
          )}
          <span>{searching ? 'Searching...' : 'Find Address'}</span>
        </button>
      </div>

      {results.length > 0 && (
        <div className="max-h-56 divide-y divide-swiss-line overflow-y-auto border border-swiss-black bg-white">
          {results.map((place, idx) => (
            <button
              key={`${place.latitude}-${place.longitude}-${idx}`}
              type="button"
              onClick={() => handleSelectPlace(place)}
              className="flex w-full items-start justify-between gap-3 px-3.5 py-2.5 text-left hover:bg-swiss-surface"
            >
              <div className="min-w-0">
                <p className="text-xs font-semibold text-swiss-black">
                  {place.address}
                </p>
                <p className="truncate font-mono text-[10px] text-swiss-muted">
                  {place.displayName}
                </p>
              </div>
              <span className="shrink-0 font-mono text-[10px] text-swiss-red">
                {place.latitude.toFixed(4)}, {place.longitude.toFixed(4)}
              </span>
            </button>
          ))}
        </div>
      )}

      <LeafletMap
        mode="picker"
        selectedLat={value.latitude}
        selectedLng={value.longitude}
        radiusKm={radiusKm}
        onSelectCoordinates={handleMapPinPick}
        heightClassName={heightClassName}
      />

      <div className="grid grid-cols-1 gap-3 border border-swiss-line bg-white p-3 text-xs sm:grid-cols-2 lg:grid-cols-3">
        <div className="min-w-0 sm:col-span-2">
          <p className="font-mono text-[10px] uppercase text-swiss-muted">
            Selected Location Summary {reversing ? '(Resolving...)' : ''}
          </p>
          <p className="mt-0.5 break-words font-medium text-swiss-black">
            {[
              value.landmark,
              value.locationAddress,
              value.area,
              value.city,
              value.state,
              value.pincode,
              value.country,
            ]
              .filter(Boolean)
              .join(', ') || 'No map pin selected yet — select a city, search, or click on the map.'}
          </p>
        </div>

        <div className="min-w-0">
          <p className="font-mono text-[10px] uppercase text-swiss-muted">
            Map Preview Coordinates (Lat, Lng)
          </p>
          <p className="mt-0.5 font-mono text-swiss-red">
            {hasCoords
              ? `${value.latitude!.toFixed(6)}, ${value.longitude!.toFixed(6)}`
              : 'Not pinned yet'}
          </p>
        </div>
      </div>
    </div>
  );
}
