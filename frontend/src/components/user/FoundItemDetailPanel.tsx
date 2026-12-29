import { ChangeEvent, FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  GitCompare,
  ImagePlus,
  Loader2,
  MapPin,
  ShieldCheck,
  Tag,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/useAuth';
import { extractApiErrorMessage } from '../../lib/api';
import { fetchFoundItemDetail } from '../../lib/foundItemsApi';
import { optimizeItemImage } from '../../lib/imageOptimization';
import { fetchMyLostItems } from '../../lib/lostItemsApi';
import { submitOwnershipClaim } from '../../lib/operationsApi';
import { createClientRequestId, formatFileSize } from '../../lib/uploadHelpers';
import { LostItemRecord } from '../../types/lostItems';
import { FoundCatalogDetailPayload } from '../../types/operations';
import { AlertBanner } from '../ui/AlertBanner';
import { ItemImage } from '../ui/ItemImage';
import { LeafletMap } from '../map/LeafletMap';

interface FoundItemDetailPanelProps {
  itemId: string;
  onBack: () => void;
  onOpenRelatedItem: (id: string) => void;
  onClaimSubmitted?: () => void;
}

const MAX_EVIDENCE_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export function FoundItemDetailPanel({
  itemId,
  onBack,
  onOpenRelatedItem,
  onClaimSubmitted,
}: FoundItemDetailPanelProps) {
  const { profile } = useAuth();
  const [detail, setDetail] = useState<FoundCatalogDetailPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);

  const [claimOpen, setClaimOpen] = useState(false);
  const [ownLostItems, setOwnLostItems] = useState<LostItemRecord[]>([]);
  const [selectedLostId, setSelectedLostId] = useState('');
  const [ownershipProof, setOwnershipProof] = useState('');
  const [contactPhone, setContactPhone] = useState(profile?.phone ?? '');
  const [contactEmail, setContactEmail] = useState(profile?.email ?? '');
  const [evidenceFiles, setEvidenceFiles] = useState<File[]>([]);
  const [optimizing, setOptimizing] = useState(false);
  const [submittingClaim, setSubmittingClaim] = useState(false);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [claimSuccess, setClaimSuccess] = useState<string | null>(null);

  const idempotencyKeyRef = useRef(createClientRequestId());
  const evidenceInputRef = useRef<HTMLInputElement | null>(null);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchFoundItemDetail(itemId);
      setDetail(data);
      setActivePhotoIndex(0);
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Unable to load found item details.'));
    } finally {
      setLoading(false);
    }
  }, [itemId]);

  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const data = await fetchFoundItemDetail(itemId);
        if (active) {
          setDetail(data);
          setActivePhotoIndex(0);
          setError(null);
        }
      } catch (err) {
        if (active) {
          setError(extractApiErrorMessage(err, 'Unable to load found item details.'));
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
  }, [itemId]);

  const openClaimDialog = async () => {
    setClaimOpen(true);
    setClaimError(null);
    setOwnershipProof('');
    setEvidenceFiles([]);
    setContactPhone(profile?.phone ?? '');
    setContactEmail(profile?.email ?? '');
    idempotencyKeyRef.current = createClientRequestId();
    try {
      const myLost = await fetchMyLostItems();
      setOwnLostItems(
        myLost.filter((l) => l.status === 'OPEN' || l.status === 'MATCHED'),
      );
      if (detail?.confirmedMatchesForUser[0]) {
        setSelectedLostId(detail.confirmedMatchesForUser[0].lostItemId);
      }
    } catch {
      setOwnLostItems([]);
    }
  };

  const handleEvidenceChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const selectedList = Array.from(event.target.files ?? []).slice(0, 4);
    if (selectedList.length === 0) {
      setEvidenceFiles([]);
      return;
    }

    for (const file of selectedList) {
      if (!ALLOWED_TYPES.has(file.type)) {
        setClaimError('Unsupported evidence image format. Choose JPG, PNG, or WebP.');
        if (evidenceInputRef.current) evidenceInputRef.current.value = '';
        return;
      }
      if (file.size > MAX_EVIDENCE_BYTES) {
        setClaimError(`File "${file.name}" exceeds the 5 MB upload limit.`);
        if (evidenceInputRef.current) evidenceInputRef.current.value = '';
        return;
      }
    }

    setClaimError(null);
    setOptimizing(true);
    try {
      const optimized = await Promise.all(
        selectedList.map(async (f) => (await optimizeItemImage(f)).file),
      );
      setEvidenceFiles(optimized);
    } finally {
      setOptimizing(false);
    }
  };

  const handleClaimSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!detail || submittingClaim) return;

    if (ownershipProof.trim().length < 10) {
      setClaimError('Provide detailed ownership proof (at least 10 characters).');
      return;
    }

    setSubmittingClaim(true);
    setClaimError(null);
    try {
      const matched = detail.confirmedMatchesForUser.find(
        (m) => m.lostItemId === selectedLostId,
      );
      const created = await submitOwnershipClaim({
        foundItemId: detail.item.id,
        lostItemId: selectedLostId || undefined,
        matchId: matched?.matchId,
        ownershipProof,
        claimantContactPhone: contactPhone || undefined,
        claimantContactEmail: contactEmail || undefined,
        evidencePhotos: evidenceFiles,
        idempotencyKey: idempotencyKeyRef.current,
      });
      setClaimSuccess(
        `Claim ${created.claim_code} submitted successfully and queued for staff verification.`,
      );
      setClaimOpen(false);
      onClaimSubmitted?.();
      await loadDetail();
    } catch (err) {
      setClaimError(extractApiErrorMessage(err, 'Failed to submit ownership claim.'));
    } finally {
      setSubmittingClaim(false);
    }
  };

  if (loading) {
    return (
      <section className="flex items-center gap-3 border border-swiss-black bg-white p-8 font-mono text-xs text-swiss-muted">
        <Loader2 className="h-4 w-4 animate-spin text-swiss-red" />
        <span>Loading item details from Supabase...</span>
      </section>
    );
  }

  if (error || !detail) {
    return (
      <section className="space-y-4 border border-swiss-black bg-white p-6">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 border border-swiss-black px-3 py-1.5 font-mono text-xs uppercase hover:bg-swiss-surface"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Catalog</span>
        </button>
        <AlertBanner variant="error" message={error ?? 'Found item record not found.'} />
      </section>
    );
  }

  const { item, relatedItems, confirmedMatchesForUser } = detail;
  const photos = item.signed_image_urls;
  const thumbs = item.thumbnail_urls ?? item.signed_image_urls;
  const activeUrl = photos[activePhotoIndex] ?? null;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 border border-swiss-black bg-white px-3.5 py-2 font-display text-xs font-semibold uppercase tracking-[0.12em] text-swiss-black hover:bg-swiss-surface"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to Found Items</span>
        </button>

        <span className="border border-swiss-black px-3 py-1 font-mono text-xs font-bold uppercase text-swiss-black">
          {item.reference_code} · {item.status}
        </span>
      </div>

      {claimSuccess && <AlertBanner variant="success" message={claimSuccess} />}

      <section className="grid grid-cols-1 gap-6 border border-swiss-black bg-white p-4 sm:gap-8 sm:p-6 lg:grid-cols-12">
        <div className="min-w-0 space-y-3 lg:col-span-6">
          <div className="relative">
            <ItemImage
              src={activeUrl}
              alt={item.title}
              category={item.category}
              titleHint={item.title}
              fit="contain"
              zoomable
              fullUrls={photos}
              lightboxTitle={item.title}
              lightboxSubtitle={`${item.reference_code} · ${item.category}`}
              className="h-64 w-full border border-swiss-black bg-swiss-surface sm:h-80 lg:h-96"
              imgClassName="h-full w-full object-contain bg-swiss-surface p-1"
              emptyLabel="No Photo Available"
            />
          </div>

          {photos.length > 1 && (
            <div className="grid grid-cols-4 gap-2">
              {photos.map((_, idx) => (
                <button
                  key={`${item.id}-thumb-${idx}`}
                  type="button"
                  onClick={() => setActivePhotoIndex(idx)}
                  className={`border ${
                    activePhotoIndex === idx
                      ? 'border-swiss-red ring-1 ring-swiss-red'
                      : 'border-swiss-line'
                  }`}
                >
                  <ItemImage
                    src={thumbs[idx] ?? photos[idx]}
                    alt={`${item.title} photo ${idx + 1}`}
                    fit="contain"
                    className="h-16 w-full bg-swiss-surface p-0.5"
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-col justify-between space-y-6 lg:col-span-6">
          <div className="space-y-4">
            <div className="space-y-2 border-b border-swiss-line pb-4">
              <p className="font-mono text-xs font-bold uppercase tracking-wider text-swiss-red">
                {item.category}
              </p>
              <h1 className="font-display text-2xl font-bold tracking-tight text-swiss-black sm:text-3xl">
                {item.title}
              </h1>
              <p className="text-sm leading-relaxed text-swiss-ink">
                {item.description}
              </p>
            </div>

            <dl className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
              <div className="border border-swiss-line bg-swiss-surface p-3">
                <dt className="flex items-center gap-1.5 font-mono uppercase text-swiss-muted">
                  <MapPin className="h-3.5 w-3.5 text-swiss-red" />
                  <span>Found Location</span>
                </dt>
                <dd className="mt-1 font-medium text-swiss-black">{item.found_location}</dd>
                {(item.area || item.city || item.state || item.landmark || item.pincode) && (
                  <dd className="mt-0.5 font-mono text-[11px] text-swiss-muted">
                    {[item.landmark, item.area, item.city, item.state, item.country, item.pincode]
                      .filter(Boolean)
                      .join(', ')}
                  </dd>
                )}
              </div>
              <div className="border border-swiss-line bg-swiss-surface p-3">
                <dt className="flex items-center gap-1.5 font-mono uppercase text-swiss-muted">
                  <Calendar className="h-3.5 w-3.5 text-swiss-red" />
                  <span>Found Date</span>
                </dt>
                <dd className="mt-1 font-medium text-swiss-black">
                  {new Date(item.found_at).toLocaleString()}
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
              {item.storageSummary && (
                <div className="border border-swiss-line bg-swiss-surface p-3">
                  <dt className="font-mono uppercase text-swiss-muted">
                    Custody Vault (Staff/Admin)
                  </dt>
                  <dd className="mt-1 font-mono font-semibold text-swiss-black">
                    {item.storageSummary.code} · {item.storageSummary.name} ({item.storageSummary.building})
                  </dd>
                </div>
              )}
            </dl>

            {confirmedMatchesForUser.length > 0 && (
              <div className="space-y-2 border border-swiss-red bg-white p-4">
                <div className="flex items-center gap-2 font-mono text-xs font-bold uppercase text-swiss-red">
                  <GitCompare className="h-4 w-4" />
                  <span>Confirmed Match With Your Lost Report</span>
                </div>
                {confirmedMatchesForUser.map((m) => (
                  <div key={m.matchId} className="space-y-1 text-xs">
                    <p className="font-semibold text-swiss-black">
                      {m.lostReferenceCode} — {m.lostTitle} (
                      {Math.round(m.similarityScore * 100)}% match)
                    </p>
                    {m.reasons.length > 0 && (
                      <ul className="list-inside list-disc text-swiss-muted">
                        {m.reasons.slice(0, 3).map((r) => (
                          <li key={r}>{r}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {typeof item.latitude === 'number' && typeof item.longitude === 'number' && (
            <div className="space-y-1.5">
              <p className="font-mono text-[10px] font-bold uppercase text-swiss-muted">
                Found Spot Coordinates ({item.latitude.toFixed(5)}, {item.longitude.toFixed(5)})
              </p>
              <LeafletMap
                mode="readonly"
                selectedLat={item.latitude}
                selectedLng={item.longitude}
                zoom={15}
                heightClassName="h-44"
              />
            </div>
          )}

          <div className="border-t border-swiss-line pt-4">
            {item.canClaim && profile?.role === 'USER' ? (
              <button
                type="button"
                onClick={() => void openClaimDialog()}
                className="inline-flex w-full items-center justify-center gap-2 bg-swiss-red px-5 py-3 font-display text-xs font-semibold uppercase tracking-[0.14em] text-white hover:bg-swiss-red-dark"
              >
                <ShieldCheck className="h-4 w-4" />
                <span>Claim This Item</span>
              </button>
            ) : (
              <p className="border border-swiss-line bg-swiss-surface px-4 py-3 font-mono text-xs text-swiss-muted">
                {profile?.role !== 'USER'
                  ? `Staff/Admin custody inspection view · Status: ${item.status}`
                  : item.claimEligibilityReason ?? `Status: ${item.status}`}
              </p>
            )}
          </div>
        </div>
      </section>

      {relatedItems.length > 0 && (
        <section className="space-y-4 border border-swiss-black bg-white p-4 sm:p-6">
          <div className="border-b border-swiss-line pb-3">
            <h2 className="font-display text-sm font-bold uppercase tracking-[0.14em] text-swiss-black">
              Related Found Items ({item.category})
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {relatedItems.map((rel) => (
              <button
                key={rel.id}
                type="button"
                onClick={() => onOpenRelatedItem(rel.id)}
                className="flex flex-col border border-swiss-black bg-white p-3 text-left transition-colors hover:border-swiss-red"
              >
                <ItemImage
                  src={rel.signed_image_urls[0] ?? rel.thumbnail_urls?.[0]}
                  alt={rel.title}
                  category={rel.category}
                  titleHint={rel.title}
                  fit="contain"
                  className="h-36 w-full border border-swiss-line bg-swiss-surface p-1"
                />
                <p className="mt-2 font-mono text-[10px] font-bold text-swiss-red">
                  {rel.reference_code}
                </p>
                <p className="line-clamp-1 font-display text-sm font-bold text-swiss-black">
                  {rel.title}
                </p>
                <p className="line-clamp-1 font-mono text-[11px] text-swiss-muted">
                  {rel.found_location}
                </p>
              </button>
            ))}
          </div>
        </section>
      )}

      {claimOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Submit ownership claim for ${item.title}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-4"
        >
          <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto border border-swiss-black bg-white p-4 sm:p-6">
            <div className="flex items-center justify-between border-b border-swiss-line pb-3">
              <div>
                <p className="font-mono text-xs font-bold text-swiss-red">
                  Ownership Claim · {item.reference_code}
                </p>
                <h3 className="font-display text-lg font-bold text-swiss-black">
                  {item.title}
                </h3>
              </div>
              <button
                type="button"
                disabled={submittingClaim}
                onClick={() => setClaimOpen(false)}
                className="border border-swiss-black p-2"
                aria-label="Close claim modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleClaimSubmit(e)} className="mt-4 space-y-4">
              {claimError && <AlertBanner variant="error" message={claimError} />}

              {ownLostItems.length > 0 && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="detail-claim-lost"
                    className="block font-display text-xs font-semibold uppercase tracking-[0.14em]"
                  >
                    Link Your Lost Item Report (Optional)
                  </label>
                  <select
                    id="detail-claim-lost"
                    value={selectedLostId}
                    onChange={(e) => setSelectedLostId(e.target.value)}
                    className="w-full border border-swiss-black bg-white px-3 py-2 text-sm"
                  >
                    <option value="">None (direct claim)</option>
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
                  htmlFor="detail-claim-proof"
                  className="block font-display text-xs font-semibold uppercase tracking-[0.14em]"
                >
                  Ownership Proof &amp; Secret Details *
                </label>
                <textarea
                  id="detail-claim-proof"
                  rows={4}
                  disabled={submittingClaim}
                  value={ownershipProof}
                  onChange={(e) => setOwnershipProof(e.target.value)}
                  placeholder="Provide non-public proof (serial digits, markings, contents, purchase details)..."
                  className="w-full border border-swiss-black bg-white px-3 py-2 text-sm focus:border-swiss-red focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <input
                  type="tel"
                  aria-label="Contact phone"
                  disabled={submittingClaim}
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  placeholder="Contact Phone"
                  className="w-full border border-swiss-black bg-white px-3 py-2 text-sm"
                />
                <input
                  type="email"
                  aria-label="Contact email"
                  disabled={submittingClaim}
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  placeholder="Contact Email"
                  className="w-full border border-swiss-black bg-white px-3 py-2 text-sm"
                />
              </div>

              <div className="space-y-2 border border-swiss-line bg-swiss-surface p-3">
                <label
                  htmlFor="detail-claim-evidence"
                  className="inline-flex cursor-pointer items-center gap-2 border border-swiss-black bg-white px-3 py-2 font-display text-xs font-semibold uppercase tracking-wider hover:bg-swiss-black hover:text-white"
                >
                  <ImagePlus className="h-4 w-4" />
                  <span>Attach Evidence Photos (Up to 4)</span>
                </label>
                <input
                  ref={evidenceInputRef}
                  id="detail-claim-evidence"
                  type="file"
                  multiple
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => void handleEvidenceChange(e)}
                  className="sr-only"
                />
                {evidenceFiles.length > 0 && (
                  <ul className="space-y-1 font-mono text-[11px] text-swiss-ink">
                    {evidenceFiles.map((f, i) => (
                      <li key={`${f.name}-${i}`}>
                        {f.name} ({formatFileSize(f.size)})
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:items-center sm:justify-end sm:gap-3">
                <button
                  type="button"
                  disabled={submittingClaim}
                  onClick={() => setClaimOpen(false)}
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
    </div>
  );
}
