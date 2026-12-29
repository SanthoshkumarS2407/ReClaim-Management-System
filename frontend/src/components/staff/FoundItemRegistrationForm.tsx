import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, PackagePlus, RefreshCw } from 'lucide-react';
import {
  CANONICAL_ITEM_CATEGORIES,
  LEGACY_ITEM_CATEGORIES,
} from '../../data/categories';
import { DEFAULT_COUNTRY, DEFAULT_STATE } from '../../data/locations';
import { extractApiErrorMessage } from '../../lib/api';
import {
  fetchStorageLocations,
  registerFoundItem,
} from '../../lib/foundItemsApi';
import { createClientRequestId } from '../../lib/uploadHelpers';
import {
  FoundItemRecord,
  StorageLocation,
} from '../../types/foundItems';
import { LocationSelectionValue } from '../../types/location';
import { LocationPickerWidget } from '../map/LocationPickerWidget';
import { AlertBanner } from '../ui/AlertBanner';
import { ItemImage } from '../ui/ItemImage';
import { MultiPhotoPicker } from '../ui/MultiPhotoPicker';

const EMPTY_FOUND_LOCATION: LocationSelectionValue = {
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
};

interface FoundItemRegistrationFormProps {
  onRegistered: (item: FoundItemRecord) => void;
}

export function FoundItemRegistrationForm({
  onRegistered,
}: FoundItemRegistrationFormProps) {
  const [locations, setLocations] = useState<StorageLocation[]>([]);
  const [loadingLocations, setLoadingLocations] = useState(true);
  const [locationsError, setLocationsError] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [categorySelect, setCategorySelect] = useState<string>(CANONICAL_ITEM_CATEGORIES[0]);
  const [customCategory, setCustomCategory] = useState('');
  const category = categorySelect === '__CUSTOM__' ? customCategory.trim() : categorySelect;
  const [brand, setBrand] = useState('');
  const [description, setDescription] = useState('');
  const [foundLocation, setFoundLocation] = useState('');
  const [foundAt, setFoundAt] = useState('');
  const [color, setColor] = useState('');
  const [distinctiveFeatures, setDistinctiveFeatures] = useState('');
  const [finderName, setFinderName] = useState('');
  const [finderContact, setFinderContact] = useState('');
  const [geoSelection, setGeoSelection] =
    useState<LocationSelectionValue>(EMPTY_FOUND_LOCATION);
  const [storageLocationId, setStorageLocationId] = useState('');
  const [photoFiles, setPhotoFiles] = useState<File[]>([]);
  const [optimizingPhoto, setOptimizingPhoto] = useState(false);
  const [photoResetSignal, setPhotoResetSignal] = useState(0);

  const [fieldErrors, setFieldErrors] = useState<Record<string, string | null>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const submitLockRef = useRef(false);
  const idempotencyKeyRef = useRef<string>(createClientRequestId());

  const loadLocations = useCallback(async () => {
    setLoadingLocations(true);
    setLocationsError(null);
    try {
      const activeLocations = await fetchStorageLocations(false);
      setLocations(activeLocations);
      setStorageLocationId((prev) => {
        if (prev && activeLocations.some((l) => l.id === prev)) {
          return prev;
        }
        return activeLocations[0]?.id ?? '';
      });
    } catch (err) {
      setLocationsError(
        extractApiErrorMessage(err, 'Unable to load storage locations from database.'),
      );
    } finally {
      setLoadingLocations(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const initLocations = async () => {
      try {
        const activeLocations = await fetchStorageLocations(false);
        if (active) {
          setLocations(activeLocations);
          setStorageLocationId(activeLocations[0]?.id ?? '');
          setLocationsError(null);
        }
      } catch (err) {
        if (active) {
          setLocationsError(
            extractApiErrorMessage(err, 'Unable to load storage locations from database.'),
          );
        }
      } finally {
        if (active) {
          setLoadingLocations(false);
        }
      }
    };
    void initLocations();
    return () => {
      active = false;
    };
  }, []);

  const validateForm = (): Record<string, string | null> => {
    const errors: Record<string, string | null> = {};

    const trimmedTitle = title.trim();
    if (trimmedTitle.length < 2 || trimmedTitle.length > 150) {
      errors.title = 'Item name/title must be between 2 and 150 characters.';
    }

    if (!category.trim()) {
      errors.category = 'Please select a category.';
    }

    const trimmedDesc = description.trim();
    if (trimmedDesc.length < 5 || trimmedDesc.length > 2000) {
      errors.description = 'Detailed description must be between 5 and 2000 characters.';
    }

    const trimmedLoc = foundLocation.trim();
    if (trimmedLoc.length < 2 || trimmedLoc.length > 200) {
      errors.foundLocation = 'Found location must be between 2 and 200 characters.';
    }

    if (!foundAt.trim()) {
      errors.foundAt = 'Found date and time are required.';
    } else {
      const parsedDate = new Date(foundAt);
      if (Number.isNaN(parsedDate.getTime())) {
        errors.foundAt = 'Provide a valid date and time.';
      } else if (parsedDate.getTime() > Date.now() + 5 * 60 * 1000) {
        errors.foundAt = 'Found date and time cannot be in the future.';
      }
    }

    const trimmedColor = color.trim();
    if (!trimmedColor || trimmedColor.length > 60) {
      errors.color = 'Item color is required (max 60 characters).';
    }

    if (distinctiveFeatures.trim().length > 1000) {
      errors.distinctiveFeatures = 'Identifying marks must be at most 1000 characters.';
    }

    if (locations.length > 0 && !storageLocationId) {
      errors.storageLocationId = 'Please select a custody storage location.';
    }

    return errors;
  };

  const submitRegistration = async () => {
    if (submitLockRef.current) {
      return;
    }

    setSubmitError(null);
    setSubmitSuccess(null);

    const errors = validateForm();
    if (Object.values(errors).some(Boolean)) {
      setFieldErrors(errors);
      return;
    }

    setFieldErrors({});
    submitLockRef.current = true;
    setSubmitting(true);

    try {
      const created = await registerFoundItem({
        title,
        category,
        brand,
        description,
        foundLocation,
        foundAt,
        color,
        distinctiveFeatures,
        finderName,
        finderContact,
        storageLocationId: storageLocationId || undefined,
        latitude: geoSelection.latitude,
        longitude: geoSelection.longitude,
        locationAddress: geoSelection.locationAddress || undefined,
        city: geoSelection.city || undefined,
        area: geoSelection.area || undefined,
        state: geoSelection.state || undefined,
        country: geoSelection.country || DEFAULT_COUNTRY,
        landmark: geoSelection.landmark || undefined,
        pincode: geoSelection.pincode || undefined,
        locationSource: geoSelection.locationSource,
        photos: photoFiles,
        idempotencyKey: idempotencyKeyRef.current,
      });

      idempotencyKeyRef.current = createClientRequestId();
      setSubmitSuccess(
        `Registered "${created.title}" (${created.reference_code}) in the Staff Custody Queue.`,
      );
      setTitle('');
      setBrand('');
      setDescription('');
      setFoundLocation('');
      setFoundAt('');
      setColor('');
      setDistinctiveFeatures('');
      setFinderName('');
      setFinderContact('');
      setGeoSelection(EMPTY_FOUND_LOCATION);
      setPhotoFiles([]);
      setPhotoResetSignal((prev) => prev + 1);
      onRegistered(created);
    } catch (err) {
      setSubmitError(
        extractApiErrorMessage(err, 'Unable to register found item.'),
      );
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void submitRegistration();
  };

  return (
    <section className="min-w-0 space-y-6 border border-swiss-black bg-white p-4 sm:p-6">
      <div className="flex flex-col gap-3 border-b border-swiss-line pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <PackagePlus className="h-4 w-4 shrink-0 text-swiss-red" />
          <h2 className="font-display text-sm font-bold uppercase tracking-[0.14em]">
            Found Item Registration
          </h2>
        </div>
        <span className="font-mono text-[11px] uppercase tracking-wider text-swiss-muted">
          Saves to public.found_items + Private Storage
        </span>
      </div>

      {locationsError && <AlertBanner variant="error" message={locationsError} />}
      {submitError && (
        <div className="space-y-2 border border-swiss-red bg-white p-3">
          <AlertBanner variant="error" message={submitError} />
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <span className="font-mono text-[11px] text-swiss-muted">
              Safe idempotent retry enabled — retrying will not create duplicate items.
            </span>
            <button
              type="button"
              disabled={submitting || optimizingPhoto}
              onClick={() => void submitRegistration()}
              className="inline-flex items-center gap-1.5 border border-swiss-black bg-white px-3 py-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-swiss-black hover:bg-swiss-surface disabled:opacity-60"
            >
              <RefreshCw className={`h-3 w-3 ${submitting ? 'animate-spin' : ''}`} />
              <span>Retry Upload &amp; Save</span>
            </button>
          </div>
        </div>
      )}
      {submitSuccess && <AlertBanner variant="success" message={submitSuccess} />}

      {!loadingLocations && locations.length === 0 && !locationsError && (
        <AlertBanner
          variant="info"
          message="No active storage locations exist in public.storage_locations yet. An ADMIN can create storage locations in Admin Dashboard → Storage Locations, or you may register this item without a storage assignment."
        />
      )}

      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5" noValidate>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="space-y-1.5">
            <label
              htmlFor="found-title"
              className="block font-display text-xs font-semibold uppercase tracking-[0.14em] text-swiss-black"
            >
              Item Name / Title *
            </label>
            <input
              id="found-title"
              type="text"
              disabled={submitting}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Space Gray Laptop"
              className={`w-full border bg-white px-3.5 py-2.5 text-sm focus:outline-none disabled:bg-swiss-surface ${
                fieldErrors.title ? 'border-swiss-red' : 'border-swiss-black focus:border-swiss-red'
              }`}
            />
            {fieldErrors.title && (
              <p className="font-mono text-[11px] text-swiss-red">{fieldErrors.title}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="found-category"
              className="block font-display text-xs font-semibold uppercase tracking-[0.14em] text-swiss-black"
            >
              Category *
            </label>
            <select
              id="found-category"
              disabled={submitting}
              value={categorySelect}
              onChange={(e) => setCategorySelect(e.target.value)}
              className={`w-full border bg-white px-3.5 py-2.5 text-sm focus:outline-none disabled:bg-swiss-surface ${
                fieldErrors.category ? 'border-swiss-red' : 'border-swiss-black focus:border-swiss-red'
              }`}
            >
              <optgroup label="Item Categories">
                {CANONICAL_ITEM_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </optgroup>
              <optgroup label="General / Legacy Categories">
                {LEGACY_ITEM_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </optgroup>
              <option value="__CUSTOM__">+ Custom Category...</option>
            </select>
            {categorySelect === '__CUSTOM__' && (
              <input
                id="found-custom-category"
                type="text"
                disabled={submitting}
                value={customCategory}
                onChange={(e) => setCustomCategory(e.target.value)}
                placeholder="Enter custom category name"
                className="mt-1.5 w-full border border-swiss-black bg-white px-3 py-2 text-sm focus:border-swiss-red focus:outline-none"
              />
            )}
            {fieldErrors.category && (
              <p className="font-mono text-[11px] text-swiss-red">{fieldErrors.category}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="found-color"
              className="block font-display text-xs font-semibold uppercase tracking-[0.14em] text-swiss-black"
            >
              Item Color *
            </label>
            <input
              id="found-color"
              type="text"
              disabled={submitting}
              value={color}
              onChange={(e) => setColor(e.target.value)}
              placeholder="e.g., Matte Black"
              className={`w-full border bg-white px-3.5 py-2.5 text-sm focus:outline-none disabled:bg-swiss-surface ${
                fieldErrors.color ? 'border-swiss-red' : 'border-swiss-black focus:border-swiss-red'
              }`}
            />
            {fieldErrors.color && (
              <p className="font-mono text-[11px] text-swiss-red">{fieldErrors.color}</p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <label
              htmlFor="found-brand"
              className="block font-display text-xs font-semibold uppercase tracking-[0.14em] text-swiss-black"
            >
              Brand (Optional)
            </label>
            <input
              id="found-brand"
              type="text"
              disabled={submitting}
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
              placeholder="e.g., Apple, Dell, Samsonite"
              className="w-full border border-swiss-black bg-white px-3.5 py-2.5 text-sm focus:border-swiss-red focus:outline-none disabled:bg-swiss-surface"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="found-finder-name"
              className="block font-display text-xs font-semibold uppercase tracking-[0.14em] text-swiss-black"
            >
              Finder Name (Optional)
            </label>
            <input
              id="found-finder-name"
              type="text"
              disabled={submitting}
              value={finderName}
              onChange={(e) => setFinderName(e.target.value)}
              placeholder="Campus security / student name"
              className="w-full border border-swiss-black bg-white px-3.5 py-2.5 text-sm focus:border-swiss-red focus:outline-none disabled:bg-swiss-surface"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="found-finder-contact"
              className="block font-display text-xs font-semibold uppercase tracking-[0.14em] text-swiss-black"
            >
              Intake / Finder Contact (Optional)
            </label>
            <input
              id="found-finder-contact"
              type="text"
              disabled={submitting}
              value={finderContact}
              onChange={(e) => setFinderContact(e.target.value)}
              placeholder="Desk log / phone extension"
              className="w-full border border-swiss-black bg-white px-3.5 py-2.5 text-sm focus:border-swiss-red focus:outline-none disabled:bg-swiss-surface"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="space-y-1.5">
            <label
              htmlFor="found-location"
              className="block font-display text-xs font-semibold uppercase tracking-[0.14em] text-swiss-black"
            >
              Found Location *
            </label>
            <input
              id="found-location"
              type="text"
              disabled={submitting}
              value={foundLocation}
              onChange={(e) => setFoundLocation(e.target.value)}
              placeholder="e.g., Central Library, 2nd Floor"
              className={`w-full border bg-white px-3.5 py-2.5 text-sm focus:outline-none disabled:bg-swiss-surface ${
                fieldErrors.foundLocation
                  ? 'border-swiss-red'
                  : 'border-swiss-black focus:border-swiss-red'
              }`}
            />
            {fieldErrors.foundLocation && (
              <p className="font-mono text-[11px] text-swiss-red">
                {fieldErrors.foundLocation}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="found-at"
              className="block font-display text-xs font-semibold uppercase tracking-[0.14em] text-swiss-black"
            >
              Found Date &amp; Time *
            </label>
            <input
              id="found-at"
              type="datetime-local"
              disabled={submitting}
              value={foundAt}
              onChange={(e) => setFoundAt(e.target.value)}
              className={`w-full border bg-white px-3.5 py-2.5 text-sm focus:outline-none disabled:bg-swiss-surface ${
                fieldErrors.foundAt ? 'border-swiss-red' : 'border-swiss-black focus:border-swiss-red'
              }`}
            />
            {fieldErrors.foundAt && (
              <p className="font-mono text-[11px] text-swiss-red">{fieldErrors.foundAt}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="found-storage-location"
                className="block font-display text-xs font-semibold uppercase tracking-[0.14em] text-swiss-black"
              >
                Storage Location {locations.length > 0 ? '*' : '(Optional)'}
              </label>
              <button
                type="button"
                onClick={() => void loadLocations()}
                disabled={loadingLocations || submitting}
                className="inline-flex items-center gap-1 font-mono text-[10px] uppercase text-swiss-muted hover:text-swiss-red"
              >
                <RefreshCw
                  className={`h-3 w-3 ${loadingLocations ? 'animate-spin' : ''}`}
                />
                <span>Reload</span>
              </button>
            </div>
            <select
              id="found-storage-location"
              disabled={submitting || loadingLocations}
              value={storageLocationId}
              onChange={(e) => setStorageLocationId(e.target.value)}
              className={`w-full border bg-white px-3.5 py-2.5 text-sm focus:outline-none disabled:bg-swiss-surface ${
                fieldErrors.storageLocationId
                  ? 'border-swiss-red'
                  : 'border-swiss-black focus:border-swiss-red'
              }`}
            >
              {loadingLocations ? (
                <option value="">Loading storage locations...</option>
              ) : locations.length === 0 ? (
                <option value="">Unassigned (no active storage locations)</option>
              ) : (
                <>
                  <option value="">Select custody storage location...</option>
                  {locations.map((loc) => (
                    <option key={loc.id} value={loc.id}>
                      {loc.code} — {loc.name} ({loc.building}
                      {loc.floor_or_zone ? `, ${loc.floor_or_zone}` : ''})
                    </option>
                  ))}
                </>
              )}
            </select>
            {fieldErrors.storageLocationId && (
              <p className="font-mono text-[11px] text-swiss-red">
                {fieldErrors.storageLocationId}
              </p>
            )}
          </div>
        </div>

        <LocationPickerWidget
          value={geoSelection}
          onChange={(next) => {
            setGeoSelection(next);
            const summary = [next.landmark, next.locationAddress, next.area, next.city]
              .filter(Boolean)
              .join(', ');
            if (!foundLocation.trim() && summary) {
              setFoundLocation(summary);
            }
          }}
          title="Pin Where Item Was Found (Separate From Storage Vault)"
          subtitle="Select Tamil Nadu city or enter manually, use GPS, or drop a map pin. Custody Storage Location above remains internal vault placement."
          heightClassName="h-60 sm:h-72"
          allowClear
          onClear={() => setGeoSelection(EMPTY_FOUND_LOCATION)}
          disabled={submitting}
        />

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="space-y-1.5">
            <label
              htmlFor="found-description"
              className="block font-display text-xs font-semibold uppercase tracking-[0.14em] text-swiss-black"
            >
              Detailed Description *
            </label>
            <textarea
              id="found-description"
              rows={3}
              disabled={submitting}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Condition, contents, accessories, model details..."
              className={`w-full border bg-white px-3.5 py-2.5 text-sm focus:outline-none disabled:bg-swiss-surface ${
                fieldErrors.description
                  ? 'border-swiss-red'
                  : 'border-swiss-black focus:border-swiss-red'
              }`}
            />
            {fieldErrors.description && (
              <p className="font-mono text-[11px] text-swiss-red">
                {fieldErrors.description}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="found-marks"
              className="block font-display text-xs font-semibold uppercase tracking-[0.14em] text-swiss-black"
            >
              Identifying Marks
            </label>
            <textarea
              id="found-marks"
              rows={3}
              disabled={submitting}
              value={distinctiveFeatures}
              onChange={(e) => setDistinctiveFeatures(e.target.value)}
              placeholder="Stickers, scratches, serial suffix, engravings (kept private for claim verification)..."
              className={`w-full border bg-white px-3.5 py-2.5 text-sm focus:outline-none disabled:bg-swiss-surface ${
                fieldErrors.distinctiveFeatures
                  ? 'border-swiss-red'
                  : 'border-swiss-black focus:border-swiss-red'
              }`}
            />
            {fieldErrors.distinctiveFeatures && (
              <p className="font-mono text-[11px] text-swiss-red">
                {fieldErrors.distinctiveFeatures}
              </p>
            )}
          </div>
        </div>

        <div className="space-y-2.5">
          <MultiPhotoPicker
            key={photoResetSignal}
            id="found-photo"
            label="Item Photographs (Cloudinary / Secure Storage)"
            disabled={submitting}
            maxFiles={4}
            onChange={(files, optimizing, photoErr) => {
              setPhotoFiles(files);
              setOptimizingPhoto(optimizing);
              setFieldErrors((prev) => ({ ...prev, photo: photoErr }));
            }}
          />
          {photoFiles.length === 0 && category && (
            <div className="flex items-center gap-3 border border-swiss-line bg-swiss-surface p-2.5">
              <ItemImage
                src={null}
                alt={category}
                category={category}
                titleHint={title}
                compact
                fit="cover"
                className="h-14 w-14 shrink-0 border border-swiss-line bg-white"
              />
              <p className="font-mono text-[11px] text-swiss-muted">
                No photo selected yet — an illustrative category image for{' '}
                <span className="font-semibold text-swiss-black">{category}</span> will be labeled automatically if none is uploaded.
              </p>
            </div>
          )}
          {fieldErrors.photo && (
            <p className="font-mono text-[11px] text-swiss-red">{fieldErrors.photo}</p>
          )}
        </div>

        <button
          type="submit"
          disabled={submitting || optimizingPhoto}
          className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 bg-swiss-red px-6 py-3 font-display text-xs font-semibold uppercase tracking-[0.16em] text-white transition-colors hover:bg-swiss-red-dark disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
        >
          {optimizingPhoto ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Optimizing Image...</span>
            </>
          ) : submitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Registering Found Item...</span>
            </>
          ) : (
            <>
              <PackagePlus className="h-4 w-4" />
              <span>Register Found Item</span>
            </>
          )}
        </button>
      </form>
    </section>
  );
}
