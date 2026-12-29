import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Loader2,
  MapPin,
  ShieldAlert,
  Tag,
} from 'lucide-react';
import { extractApiErrorMessage } from '../../lib/api';
import { fetchDiscoveryItemDetail } from '../../lib/locationApi';
import { DiscoveryLostItemDetail } from '../../types/location';
import { LeafletMap } from '../map/LeafletMap';
import { AlertBanner } from '../ui/AlertBanner';
import { ItemImage } from '../ui/ItemImage';

interface DiscoveryLostDetailPanelProps {
  itemId: string;
  onBack: () => void;
}

export function DiscoveryLostDetailPanel({
  itemId,
  onBack,
}: DiscoveryLostDetailPanelProps) {
  const [detail, setDetail] = useState<DiscoveryLostItemDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const res = await fetchDiscoveryItemDetail('LOST', itemId);
        if (!active) return;
        if (res.itemType === 'LOST') {
          setDetail(res);
          setError(null);
        }
      } catch (err) {
        if (active) {
          setError(extractApiErrorMessage(err, 'Unable to load lost item details.'));
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [itemId]);

  if (loading) {
    return (
      <section className="flex items-center gap-3 border border-swiss-black bg-white p-6 font-mono text-xs text-swiss-muted sm:p-8">
        <Loader2 className="h-4 w-4 animate-spin text-swiss-red" />
        <span>Loading lost item details...</span>
      </section>
    );
  }

  if (error || !detail) {
    return (
      <section className="space-y-4 border border-swiss-black bg-white p-4 sm:p-6">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[40px] items-center gap-2 border border-swiss-black px-3.5 py-2 font-mono text-xs uppercase hover:bg-swiss-surface"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Listings</span>
        </button>
        <AlertBanner variant="error" message={error ?? 'Lost item record not found.'} />
      </section>
    );
  }

  const { item } = detail;
  const photos = item.signed_image_urls ?? [];
  const thumbs = item.thumbnail_urls ?? photos;

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[40px] items-center gap-2 border border-swiss-black bg-white px-3.5 py-2 font-display text-xs font-semibold uppercase tracking-[0.12em] text-swiss-black hover:bg-swiss-surface"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to Listings</span>
        </button>

        <span className="border border-swiss-black px-3 py-1 font-mono text-xs font-bold uppercase text-swiss-black">
          LOST · {item.reference_code} · {item.status}
        </span>
      </div>

      <section className="grid grid-cols-1 gap-6 border border-swiss-black bg-white p-4 sm:p-6 lg:grid-cols-12">
        <div className="min-w-0 space-y-4 lg:col-span-5">
          <ItemImage
            src={photos[0]}
            alt={item.title}
            category={item.category}
            titleHint={item.title}
            fit="contain"
            zoomable
            fullUrls={photos}
            lightboxTitle={item.title}
            lightboxSubtitle={`LOST · ${item.reference_code}`}
            className="h-64 w-full border border-swiss-black bg-swiss-surface sm:h-80"
            imgClassName="h-full w-full object-contain bg-swiss-surface p-1"
            emptyLabel="No Photo Available"
          />

          {photos.length > 1 && (
            <div className="grid grid-cols-4 gap-2">
              {photos.map((url, idx) => (
                <ItemImage
                  key={`${item.id}-lost-thumb-${idx}`}
                  src={thumbs[idx] ?? url}
                  alt={`${item.title} photo ${idx + 1}`}
                  fit="contain"
                  zoomable
                  fullUrls={photos}
                  lightboxTitle={item.title}
                  lightboxSubtitle={`LOST · ${item.reference_code}`}
                  className="h-16 w-full border border-swiss-line bg-swiss-surface p-0.5"
                />
              ))}
            </div>
          )}

          {item.hasCoordinates &&
          typeof item.latitude === 'number' &&
          typeof item.longitude === 'number' ? (
            <LeafletMap
              mode="readonly"
              selectedLat={item.latitude}
              selectedLng={item.longitude}
              zoom={15}
              heightClassName="h-56"
            />
          ) : (
            <div className="border border-swiss-line bg-swiss-surface p-3 font-mono text-xs text-swiss-muted">
              Map coordinates unavailable for this legacy report. Text location is shown alongside.
            </div>
          )}
        </div>

        <div className="min-w-0 space-y-5 lg:col-span-7">
          <div className="space-y-2 border-b border-swiss-line pb-4">
            <p className="font-mono text-xs font-bold uppercase text-swiss-red">
              {item.category}
            </p>
            <h1 className="font-display text-2xl font-bold tracking-tight text-swiss-black sm:text-3xl">
              {item.title}
            </h1>
            <p className="text-sm leading-relaxed text-swiss-ink">{item.description}</p>
          </div>

          <dl className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
            <div className="border border-swiss-line bg-swiss-surface p-3">
              <dt className="flex items-center gap-1.5 font-mono uppercase text-swiss-muted">
                <MapPin className="h-3.5 w-3.5 text-swiss-red" />
                <span>Last Seen Location</span>
              </dt>
              <dd className="mt-1 font-medium text-swiss-black">
                {item.lost_location}
              </dd>
              {item.location_address && (
                <dd className="mt-1 font-mono text-[11px] text-swiss-muted">
                  {item.location_address}
                </dd>
              )}
            </div>

            <div className="border border-swiss-line bg-swiss-surface p-3">
              <dt className="flex items-center gap-1.5 font-mono uppercase text-swiss-muted">
                <Calendar className="h-3.5 w-3.5 text-swiss-red" />
                <span>Lost Date</span>
              </dt>
              <dd className="mt-1 font-medium text-swiss-black">
                {new Date(item.lost_at).toLocaleString()}
              </dd>
            </div>

            <div className="border border-swiss-line bg-swiss-surface p-3">
              <dt className="flex items-center gap-1.5 font-mono uppercase text-swiss-muted">
                <Tag className="h-3.5 w-3.5 text-swiss-red" />
                <span>Brand &amp; Color</span>
              </dt>
              <dd className="mt-1 font-medium text-swiss-black">
                {[item.brand, item.color].filter(Boolean).join(' · ') || 'Not specified'}
              </dd>
            </div>

            <div className="border border-swiss-line bg-swiss-surface p-3">
              <dt className="font-mono uppercase text-swiss-muted">City / State / Landmark</dt>
              <dd className="mt-1 font-mono text-swiss-black">
                {[item.landmark, item.area, item.city, item.state, item.country, item.pincode]
                  .filter(Boolean)
                  .join(', ') || 'Location unavailable'}
              </dd>
            </div>
          </dl>

          {item.isOwnReport ? (
            <div className="space-y-2 border border-swiss-black bg-swiss-surface p-4 text-xs">
              <p className="font-mono text-[10px] font-bold uppercase text-swiss-red">
                Private Verification Notes (Visible Only to You &amp; Staff)
              </p>
              <p className="whitespace-pre-wrap text-swiss-ink">
                {item.distinctive_features || 'No secret identifying features added.'}
              </p>
            </div>
          ) : (
            <div className="flex items-start gap-2.5 border border-swiss-line bg-swiss-surface p-4 text-xs text-swiss-ink">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-swiss-red" />
              <span>
                Privacy-protected lost item listing: reporter identity, contact details, and confidential verification features are hidden. If you found this item, please hand it in to campus Custody Staff with reference{' '}
                <strong>{item.reference_code}</strong>.
              </span>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
