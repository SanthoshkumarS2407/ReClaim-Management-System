import { FormEvent, useRef, useState } from 'react';
import { FilePlus2, Loader2, RefreshCw } from 'lucide-react';
import {
  CANONICAL_ITEM_CATEGORIES,
  LEGACY_ITEM_CATEGORIES,
} from '../../data/categories';
import { DEFAULT_COUNTRY, DEFAULT_STATE } from '../../data/locations';
import { extractApiErrorMessage } from '../../lib/api';
import { reportLostItem } from '../../lib/lostItemsApi';
import { createClientRequestId } from '../../lib/uploadHelpers';
import { LostItemRecord } from '../../types/lostItems';
import { LocationSelectionValue } from '../../types/location';
import { LocationPickerWidget } from '../map/LocationPickerWidget';
import { AlertBanner } from '../ui/AlertBanner';
import { ItemImage } from '../ui/ItemImage';
import { MultiPhotoPicker } from '../ui/MultiPhotoPicker';

const EMPTY_LOCATION_VALUE: LocationSelectionValue = {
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

interface LostItemReportFormProps {
  onReported: (item: LostItemRecord) => void;
}

export function LostItemReportForm({ onReported }: LostItemReportFormProps) {
  const [title, setTitle] = useState('');
  const [categorySelect, setCategorySelect] = useState<string>(CANONICAL_ITEM_CATEGORIES[0]);
  const [customCategory, setCustomCategory] = useState('');
  const category = categorySelect === '__CUSTOM__' ? customCategory.trim() : categorySelect;
  const [brand, setBrand] = useState('');
  const [color, setColor] = useState('');
  const [lostLocation, setLostLocation] = useState('');
  const [lostAt, setLostAt] = useState('');
  const [description, setDescription] = useState('');
  const [distinctiveFeatures, setDistinctiveFeatures] = useState('');
  const [geoSelection, setGeoSelection] =
    useState<LocationSelectionValue>(EMPTY_LOCATION_VALUE);

  const [photoFiles, setPhotoFiles] = useState<File[]>([]);
  const [optimizingPhoto, setOptimizingPhoto] = useState(false);
  const [photoResetSignal, setPhotoResetSignal] = useState(0);

  const [fieldErrors, setFieldErrors] = useState<Record<string, string | null>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const submitLockRef = useRef(false);
  const idempotencyKeyRef = useRef<string>(createClientRequestId());

  const validateForm = (): Record<string, string | null> => {
    const errors: Record<string, string | null> = {};

    const trimmedTitle = title.trim();
    if (trimmedTitle.length < 2 || trimmedTitle.length > 150) {
      errors.title = 'Item name must be between 2 and 150 characters.';
    }

    if (!category.trim()) {
      errors.category = 'Please select a category.';
    }

    if (brand.trim().length > 80) {
      errors.brand = 'Brand must be at most 80 characters.';
    }

    if (color.trim().length > 60) {
      errors.color = 'Color must be at most 60 characters.';
    }

    const trimmedLoc = lostLocation.trim();
    if (trimmedLoc.length < 2 || trimmedLoc.length > 200) {
      errors.lostLocation = 'Last seen location must be between 2 and 200 characters.';
    }

    if (!lostAt.trim()) {
      errors.lostAt = 'Lost date and approximate time are required.';
    } else {
      const parsedDate = new Date(lostAt);
      if (Number.isNaN(parsedDate.getTime())) {
        errors.lostAt = 'Provide a valid date and approximate time.';
      } else if (parsedDate.getTime() > Date.now() + 5 * 60 * 1000) {
        errors.lostAt = 'Lost date and time cannot be in the future.';
      }
    }

    const trimmedDesc = description.trim();
    if (trimmedDesc.length < 5 || trimmedDesc.length > 2000) {
      errors.description = 'Detailed description must be between 5 and 2000 characters.';
    }

    if (distinctiveFeatures.trim().length > 1000) {
      errors.distinctiveFeatures = 'Additional identifying details must be at most 1000 characters.';
    }

    return errors;
  };

  const submitLostReport = async () => {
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
      const created = await reportLostItem({
        title,
        category,
        description,
        brand,
        color,
        lostLocation,
        lostAt,
        distinctiveFeatures,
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
        `Lost report submitted (${created.reference_code}). Track status anytime in My Lost Reports.`,
      );
      setTitle('');
      setBrand('');
      setColor('');
      setLostLocation('');
      setLostAt('');
      setDescription('');
      setDistinctiveFeatures('');
      setGeoSelection(EMPTY_LOCATION_VALUE);
      setPhotoFiles([]);
      setPhotoResetSignal((prev) => prev + 1);
      onReported(created);
    } catch (err) {
      setSubmitError(
        extractApiErrorMessage(err, 'Unable to submit lost item report. Please try again.'),
      );
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void submitLostReport();
  };

  return (
    <section className="min-w-0 space-y-6 border border-swiss-black bg-white p-4 sm:p-6">
      <div className="flex flex-col gap-3 border-b border-swiss-line pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <FilePlus2 className="h-4 w-4 shrink-0 text-swiss-red" />
          <h2 className="font-display text-sm font-bold uppercase tracking-[0.14em]">
            Report a Lost Item
          </h2>
        </div>
        <span className="font-mono text-[11px] uppercase tracking-wider text-swiss-muted">
          Private to Your Account · Generates LST Reference
        </span>
      </div>

      {submitError && (
        <div className="space-y-2 border border-swiss-red bg-white p-3">
          <AlertBanner variant="error" message={submitError} />
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <span className="font-mono text-[11px] text-swiss-muted">
              Safe idempotent retry enabled — retrying will not create duplicate reports.
            </span>
            <button
              type="button"
              disabled={submitting || optimizingPhoto}
              onClick={() => void submitLostReport()}
              className="inline-flex items-center gap-1.5 border border-swiss-black bg-white px-3 py-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-swiss-black hover:bg-swiss-surface disabled:opacity-60"
            >
              <RefreshCw className={`h-3 w-3 ${submitting ? 'animate-spin' : ''}`} />
              <span>Retry Upload &amp; Submit</span>
            </button>
          </div>
        </div>
      )}
      {submitSuccess && <AlertBanner variant="success" message={submitSuccess} />}

      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5" noValidate>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5 sm:col-span-2">
            <label
              htmlFor="lost-title"
              className="block font-display text-xs font-semibold uppercase tracking-[0.14em] text-swiss-black"
            >
              Item Name *
            </label>
            <input
              id="lost-title"
              type="text"
              disabled={submitting}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Silver Noise-Cancelling Headphones"
              className={`w-full border bg-white px-3.5 py-2.5 text-sm focus:outline-none disabled:bg-swiss-surface ${
                fieldErrors.title
                  ? 'border-swiss-red'
                  : 'border-swiss-black focus:border-swiss-red'
              }`}
            />
            {fieldErrors.title && (
              <p className="font-mono text-[11px] text-swiss-red">{fieldErrors.title}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="lost-category"
              className="block font-display text-xs font-semibold uppercase tracking-[0.14em] text-swiss-black"
            >
              Category *
            </label>
            <select
              id="lost-category"
              disabled={submitting}
              value={categorySelect}
              onChange={(e) => setCategorySelect(e.target.value)}
              className={`w-full border bg-white px-3.5 py-2.5 text-sm focus:outline-none disabled:bg-swiss-surface ${
                fieldErrors.category
                  ? 'border-swiss-red'
                  : 'border-swiss-black focus:border-swiss-red'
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
                id="lost-custom-category"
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
              htmlFor="lost-brand"
              className="block font-display text-xs font-semibold uppercase tracking-[0.14em] text-swiss-black"
            >
              Brand
            </label>
            <input
              id="lost-brand"
              type="text"
              disabled={submitting}
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
              placeholder="e.g., Sony, Apple, Samsonite"
              className={`w-full border bg-white px-3.5 py-2.5 text-sm focus:outline-none disabled:bg-swiss-surface ${
                fieldErrors.brand
                  ? 'border-swiss-red'
                  : 'border-swiss-black focus:border-swiss-red'
              }`}
            />
            {fieldErrors.brand && (
              <p className="font-mono text-[11px] text-swiss-red">{fieldErrors.brand}</p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="space-y-1.5">
            <label
              htmlFor="lost-color"
              className="block font-display text-xs font-semibold uppercase tracking-[0.14em] text-swiss-black"
            >
              Color
            </label>
            <input
              id="lost-color"
              type="text"
              disabled={submitting}
              value={color}
              onChange={(e) => setColor(e.target.value)}
              placeholder="e.g., Matte Silver & Black"
              className={`w-full border bg-white px-3.5 py-2.5 text-sm focus:outline-none disabled:bg-swiss-surface ${
                fieldErrors.color
                  ? 'border-swiss-red'
                  : 'border-swiss-black focus:border-swiss-red'
              }`}
            />
            {fieldErrors.color && (
              <p className="font-mono text-[11px] text-swiss-red">{fieldErrors.color}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="lost-location"
              className="block font-display text-xs font-semibold uppercase tracking-[0.14em] text-swiss-black"
            >
              Last Seen Location *
            </label>
            <input
              id="lost-location"
              type="text"
              disabled={submitting}
              value={lostLocation}
              onChange={(e) => setLostLocation(e.target.value)}
              placeholder="e.g., Science Block, Lab 302"
              className={`w-full border bg-white px-3.5 py-2.5 text-sm focus:outline-none disabled:bg-swiss-surface ${
                fieldErrors.lostLocation
                  ? 'border-swiss-red'
                  : 'border-swiss-black focus:border-swiss-red'
              }`}
            />
            {fieldErrors.lostLocation && (
              <p className="font-mono text-[11px] text-swiss-red">
                {fieldErrors.lostLocation}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="lost-at"
              className="block font-display text-xs font-semibold uppercase tracking-[0.14em] text-swiss-black"
            >
              Lost Date &amp; Approx. Time *
            </label>
            <input
              id="lost-at"
              type="datetime-local"
              disabled={submitting}
              value={lostAt}
              onChange={(e) => setLostAt(e.target.value)}
              className={`w-full border bg-white px-3.5 py-2.5 text-sm focus:outline-none disabled:bg-swiss-surface ${
                fieldErrors.lostAt
                  ? 'border-swiss-red'
                  : 'border-swiss-black focus:border-swiss-red'
              }`}
            />
            {fieldErrors.lostAt && (
              <p className="font-mono text-[11px] text-swiss-red">{fieldErrors.lostAt}</p>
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
            if (!lostLocation.trim() && summary) {
              setLostLocation(summary);
            }
          }}
          title="Last Seen City, Area & Map Location (GPS / Search / Manual)"
          subtitle="Select Tamil Nadu city or enter manually, fill area/street/landmark/pincode, use GPS, or drop a map pin."
          heightClassName="h-60 sm:h-72"
          allowClear
          onClear={() => setGeoSelection(EMPTY_LOCATION_VALUE)}
          disabled={submitting}
        />

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="space-y-1.5">
            <label
              htmlFor="lost-description"
              className="block font-display text-xs font-semibold uppercase tracking-[0.14em] text-swiss-black"
            >
              Detailed Description *
            </label>
            <textarea
              id="lost-description"
              rows={3}
              disabled={submitting}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Model, protective case, contents inside, or exact circumstances..."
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
              htmlFor="lost-identifying-details"
              className="block font-display text-xs font-semibold uppercase tracking-[0.14em] text-swiss-black"
            >
              Additional Identifying Details
            </label>
            <textarea
              id="lost-identifying-details"
              rows={3}
              disabled={submitting}
              value={distinctiveFeatures}
              onChange={(e) => setDistinctiveFeatures(e.target.value)}
              placeholder="Stickers, engravings, lockscreen wallpaper, scuff marks, or partial serial number..."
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
            id="lost-photo"
            label="Optional Reference Photographs (Cloudinary / Secure Storage)"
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
                No photo attached — listings will display an illustrative category image for{' '}
                <span className="font-semibold text-swiss-black">{category}</span> until an actual photograph is uploaded.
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
              <span>Optimizing Photo...</span>
            </>
          ) : submitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Submitting Report...</span>
            </>
          ) : (
            <>
              <FilePlus2 className="h-4 w-4" />
              <span>Submit Lost Item Report</span>
            </>
          )}
        </button>
      </form>
    </section>
  );
}
