import { ChangeEvent, FormEvent, useCallback, useEffect, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  GitCompare,
  ImagePlus,
  Loader2,
  PackageCheck,
  RefreshCw,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { extractApiErrorMessage } from '../../lib/api';
import { optimizeItemImage } from '../../lib/imageOptimization';
import {
  cancelOwnershipClaim,
  fetchClaims,
  fetchHandovers,
  fetchMatches,
  submitAdditionalClaimEvidence,
  submitOwnershipClaim,
} from '../../lib/operationsApi';
import { formatFileSize } from '../../lib/uploadHelpers';
import {
  ClaimRecord,
  ClaimStatus,
  HandoverRecord,
  MatchRecord,
} from '../../types/operations';
import { AlertBanner } from '../ui/AlertBanner';
import { ItemImage } from '../ui/ItemImage';

interface MyMatchesAndClaimsPanelProps {
  refreshSignal: number;
  onDataChanged: () => void;
  mode?: 'ALL' | 'MATCHES_ONLY' | 'CLAIMS_ONLY';
}

const CLAIM_BADGE: Record<ClaimStatus, string> = {
  PENDING: 'border-swiss-black bg-white text-swiss-black',
  UNDER_REVIEW: 'border-swiss-red bg-white text-swiss-red',
  APPROVED: 'border-swiss-red bg-swiss-red text-white',
  REJECTED: 'border-swiss-line bg-swiss-surface text-swiss-muted',
  CANCELLED: 'border-swiss-line bg-swiss-surface text-swiss-muted',
  COMPLETED: 'border-swiss-black bg-swiss-black text-white',
};

export function MyMatchesAndClaimsPanel({
  refreshSignal,
  onDataChanged,
  mode = 'ALL',
}: MyMatchesAndClaimsPanelProps) {
  const [matches, setMatches] = useState<MatchRecord[]>([]);
  const [claims, setClaims] = useState<ClaimRecord[]>([]);
  const [handovers, setHandovers] = useState<HandoverRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [claimingMatch, setClaimingMatch] = useState<MatchRecord | null>(null);
  const [matchProof, setMatchProof] = useState('');
  const [submittingMatchClaim, setSubmittingMatchClaim] = useState(false);

  const [evidenceClaimId, setEvidenceClaimId] = useState<string | null>(null);
  const [additionalProof, setAdditionalProof] = useState('');
  const [additionalFile, setAdditionalFile] = useState<File | null>(null);
  const [submittingEvidence, setSubmittingEvidence] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [mRes, cRes, hRes] = await Promise.all([
        fetchMatches({ limit: 20 }),
        fetchClaims({ scope: 'mine', limit: 20 }),
        fetchHandovers({ scope: 'mine', limit: 20 }),
      ]);
      setMatches(mRes.items);
      setClaims(cRes.items);
      setHandovers(hRes.items);
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Unable to load matches and ownership claims.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const syncPanels = async () => {
      try {
        const [mRes, cRes, hRes] = await Promise.all([
          fetchMatches({ limit: 20 }),
          fetchClaims({ scope: 'mine', limit: 20 }),
          fetchHandovers({ scope: 'mine', limit: 20 }),
        ]);
        if (active) {
          setMatches(mRes.items);
          setClaims(cRes.items);
          setHandovers(hRes.items);
          setError(null);
        }
      } catch (err) {
        if (active) {
          setError(extractApiErrorMessage(err, 'Unable to load matches and ownership claims.'));
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };
    void syncPanels();
    return () => {
      active = false;
    };
  }, [refreshSignal]);

  const handleClaimFromMatch = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!claimingMatch || !claimingMatch.found_item || submittingMatchClaim) return;
    if (matchProof.trim().length < 10) {
      setError('Provide at least 10 characters of ownership proof.');
      return;
    }

    setSubmittingMatchClaim(true);
    setError(null);
    setNotice(null);
    try {
      const created = await submitOwnershipClaim({
        foundItemId: claimingMatch.found_item_id,
        lostItemId: claimingMatch.lost_item_id,
        matchId: claimingMatch.id,
        ownershipProof: matchProof,
      });
      setNotice(`Ownership claim ${created.claim_code} submitted for matched item.`);
      setClaimingMatch(null);
      setMatchProof('');
      await loadAll();
      onDataChanged();
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to submit claim from match.'));
    } finally {
      setSubmittingMatchClaim(false);
    }
  };

  const handleEvidenceFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0] ?? null;
    if (!selected) {
      setAdditionalFile(null);
      return;
    }
    const opt = await optimizeItemImage(selected);
    setAdditionalFile(opt.file);
  };

  const handleSubmitEvidence = async (e: FormEvent<HTMLFormElement>, claimId: string) => {
    e.preventDefault();
    if (submittingEvidence) return;
    setError(null);
    setNotice(null);
    setSubmittingEvidence(true);
    try {
      const updated = await submitAdditionalClaimEvidence(claimId, {
        ownershipProof: additionalProof,
        evidencePhoto: additionalFile,
      });
      setNotice(`Additional evidence uploaded for claim ${updated.claim_code}.`);
      setEvidenceClaimId(null);
      setAdditionalProof('');
      setAdditionalFile(null);
      await loadAll();
      onDataChanged();
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to update claim evidence.'));
    } finally {
      setSubmittingEvidence(false);
    }
  };

  const handleCancelClaim = async (claim: ClaimRecord) => {
    setError(null);
    setNotice(null);
    try {
      const updated = await cancelOwnershipClaim(claim.id);
      setNotice(`Claim ${updated.claim_code} cancelled.`);
      await loadAll();
      onDataChanged();
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Unable to cancel claim.'));
    }
  };

  return (
    <div className="space-y-8">
      {/* Confirmed Matches Section */}
      {mode !== 'CLAIMS_ONLY' && (
      <section className="min-w-0 space-y-5 border border-swiss-black bg-white p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-swiss-line pb-4">
          <div className="flex min-w-0 items-start gap-2 sm:items-center">
            <GitCompare className="mt-0.5 h-4 w-4 shrink-0 text-swiss-red sm:mt-0" />
            <div className="min-w-0">
              <h2 className="font-display text-sm font-bold uppercase tracking-[0.14em] text-swiss-black">
                Confirmed Match Candidates
              </h2>
              <p className="font-mono text-[11px] text-swiss-muted">
                Staff-verified matches for your active lost item reports ({matches.length})
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void loadAll()}
            disabled={loading}
            className="inline-flex min-h-[38px] items-center gap-2 border border-swiss-black px-3 py-1.5 font-mono text-xs uppercase hover:bg-swiss-surface"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        {error && <AlertBanner variant="error" message={error} />}
        {notice && <AlertBanner variant="success" message={notice} />}

        {matches.length === 0 ? (
          <p className="border border-swiss-line bg-swiss-surface p-4 font-mono text-xs text-swiss-muted">
            No confirmed matches yet. You can also search the found items catalog below at any time.
          </p>
        ) : (
          <div className="space-y-4">
            {matches.map((match) => {
              const pct = Math.round(Number(match.similarity_score) * 100);
              const distKm = match.match_reasons?.signals?.location?.distanceKm;
              const alreadyClaimed = claims.some(
                (c) =>
                  c.found_item_id === match.found_item_id &&
                  ['PENDING', 'UNDER_REVIEW', 'APPROVED', 'COMPLETED'].includes(c.status),
              );

              return (
                <article
                  key={match.id}
                  className="space-y-3 border border-swiss-black bg-swiss-surface p-4"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex items-start gap-3">
                      <ItemImage
                        src={
                          match.found_item?.thumbnail_urls?.[0] ??
                          match.found_item?.signed_image_urls?.[0]
                        }
                        alt={match.found_item?.title ?? 'Matched found item'}
                        category={match.found_item?.category}
                        titleHint={match.found_item?.title}
                        compact
                        fit="contain"
                        zoomable
                        fullUrls={match.found_item?.signed_image_urls}
                        lightboxTitle={match.found_item?.title}
                        lightboxSubtitle={`Matched Found Item · ${match.found_item?.reference_code ?? ''}`}
                        className="h-16 w-16 shrink-0 border border-swiss-black bg-white p-0.5"
                        emptyLabel="No img"
                      />
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="inline-block bg-swiss-red px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-white">
                            {pct}% Weighted Score
                          </span>
                          {typeof distKm === 'number' && (
                            <span className="border border-swiss-black bg-white px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-swiss-black">
                              {distKm} km apart
                            </span>
                          )}
                        </div>
                        <h3 className="mt-1.5 font-display text-base font-bold text-swiss-black">
                          Found: {match.found_item?.title} ({match.found_item?.reference_code})
                        </h3>
                        <p className="font-mono text-xs text-swiss-muted">
                          Matched against your report: {match.lost_item?.reference_code} — {match.lost_item?.title}
                        </p>
                      </div>
                    </div>

                    {alreadyClaimed ? (
                      <span className="border border-swiss-black bg-white px-3 py-1.5 font-mono text-xs uppercase text-swiss-black">
                        Claim Already Active
                      </span>
                    ) : match.found_item &&
                      (match.found_item.status === 'AVAILABLE' ||
                        match.found_item.status === 'MATCHED') ? (
                      <button
                        type="button"
                        onClick={() => {
                          setClaimingMatch(match);
                          setMatchProof('');
                        }}
                        className="inline-flex items-center gap-2 bg-swiss-red px-4 py-2 font-display text-xs font-semibold uppercase tracking-wider text-white hover:bg-swiss-red-dark"
                      >
                        <ShieldCheck className="h-4 w-4" />
                        <span>Claim Match</span>
                      </button>
                    ) : null}
                  </div>

                  {match.match_reasons?.reasons && match.match_reasons.reasons.length > 0 && (
                    <ul className="space-y-1 border-t border-swiss-line pt-2 font-mono text-[11px] text-swiss-ink">
                      {match.match_reasons.reasons.map((r) => (
                        <li key={r}>• {r}</li>
                      ))}
                    </ul>
                  )}

                  {claimingMatch?.id === match.id && (
                    <form
                      onSubmit={(e) => void handleClaimFromMatch(e)}
                      className="space-y-3 border border-swiss-black bg-white p-4"
                    >
                      <label
                        htmlFor={`match-claim-proof-${match.id}`}
                        className="block font-display text-xs font-semibold uppercase tracking-wider"
                      >
                        Provide Verification Details to Claim *
                      </label>
                      <textarea
                        id={`match-claim-proof-${match.id}`}
                        rows={3}
                        value={matchProof}
                        onChange={(e) => setMatchProof(e.target.value)}
                        placeholder="Describe unique identifying marks, serial number suffix, or items inside..."
                        className="w-full border border-swiss-black p-2.5 text-sm"
                      />
                      <div className="flex gap-2">
                        <button
                          type="submit"
                          disabled={submittingMatchClaim}
                          className="inline-flex items-center gap-2 bg-swiss-red px-4 py-2 font-display text-xs font-semibold uppercase text-white"
                        >
                          {submittingMatchClaim && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                          <span>Submit Claim</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setClaimingMatch(null)}
                          className="border border-swiss-black px-4 py-2 font-display text-xs font-semibold uppercase"
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
      )}

      {/* My Ownership Claims & Recovery Progress */}
      {mode !== 'MATCHES_ONLY' && (
      <section className="min-w-0 space-y-5 border border-swiss-black bg-white p-4 sm:p-6">
        <div className="flex items-start gap-2 border-b border-swiss-line pb-4 sm:items-center">
          <PackageCheck className="mt-0.5 h-4 w-4 shrink-0 text-swiss-red sm:mt-0" />
          <div className="min-w-0">
            <h2 className="font-display text-sm font-bold uppercase tracking-[0.14em] text-swiss-black">
              My Claims &amp; Handover Recovery
            </h2>
            <p className="font-mono text-[11px] text-swiss-muted">
              Track ownership verification and physical item return ({claims.length} claims · {handovers.length} handovers)
            </p>
          </div>
        </div>

        {claims.length === 0 ? (
          <p className="border border-swiss-line bg-swiss-surface p-4 font-mono text-xs text-swiss-muted">
            You have not submitted any ownership claims yet.
          </p>
        ) : (
          <div className="space-y-4">
            {claims.map((claim) => {
              const handover = handovers.find((h) => h.claim_id === claim.id);
              const canAddEvidence =
                claim.status === 'PENDING' || claim.status === 'UNDER_REVIEW';

              return (
                <article
                  key={claim.id}
                  className="min-w-0 space-y-3 border border-swiss-black bg-white p-4 sm:p-5"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex items-start gap-3">
                      <ItemImage
                        src={
                          claim.found_item?.thumbnail_urls?.[0] ??
                          claim.found_item?.signed_image_urls?.[0]
                        }
                        alt={claim.found_item?.title ?? 'Claimed item'}
                        category={claim.found_item?.category}
                        titleHint={claim.found_item?.title}
                        compact
                        fit="contain"
                        zoomable
                        fullUrls={claim.found_item?.signed_image_urls}
                        lightboxTitle={claim.found_item?.title}
                        lightboxSubtitle={`${claim.claim_code} · ${claim.found_item?.reference_code ?? ''}`}
                        className="h-16 w-16 shrink-0 border border-swiss-black bg-swiss-surface p-0.5"
                        emptyLabel="No img"
                      />
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold text-swiss-red">
                            {claim.claim_code}
                          </span>
                          <span
                            className={`border px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${CLAIM_BADGE[claim.status]}`}
                          >
                            {claim.status}
                          </span>
                        </div>
                        <h3 className="mt-1 font-display text-base font-bold text-swiss-black">
                          {claim.found_item?.title ?? 'Custody Item'} ({claim.found_item?.reference_code})
                        </h3>
                        <p className="font-mono text-[11px] text-swiss-muted">
                          Submitted: {new Date(claim.created_at).toLocaleString()}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {canAddEvidence && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              setEvidenceClaimId((prev) =>
                                prev === claim.id ? null : claim.id,
                              )
                            }
                            className="inline-flex items-center gap-1.5 border border-swiss-black px-3 py-1.5 font-mono text-xs uppercase hover:bg-swiss-surface"
                          >
                            <Upload className="h-3.5 w-3.5 text-swiss-red" />
                            <span>Add Evidence</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleCancelClaim(claim)}
                            className="inline-flex items-center gap-1.5 border border-swiss-red px-3 py-1.5 font-mono text-xs uppercase text-swiss-red hover:bg-swiss-red hover:text-white"
                          >
                            <Ban className="h-3.5 w-3.5" />
                            <span>Cancel</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  <p className="whitespace-pre-wrap text-xs text-swiss-ink">
                    <strong>Submitted Proof:</strong> {claim.ownership_proof}
                  </p>

                  {claim.signed_document_urls.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {claim.signed_document_urls.map((url, idx) => (
                        <ItemImage
                          key={url}
                          src={url}
                          alt={`Evidence #${idx + 1}`}
                          fit="contain"
                          zoomable
                          fullUrls={claim.signed_document_urls}
                          lightboxTitle={`Claim Evidence · ${claim.claim_code}`}
                          lightboxSubtitle={claim.found_item?.title}
                          className="h-16 w-16 border border-swiss-black bg-swiss-surface p-0.5"
                        />
                      ))}
                    </div>
                  )}

                  {claim.review_notes && (
                    <div className="border border-swiss-black bg-swiss-surface p-3 text-xs">
                      <span className="font-mono text-[10px] font-bold uppercase text-swiss-red">
                        Staff Note:
                      </span>{' '}
                      {claim.review_notes}
                    </div>
                  )}

                  {claim.rejection_reason && (
                    <AlertBanner
                      variant="error"
                      message={`Rejection Reason: ${claim.rejection_reason}`}
                    />
                  )}

                  {claim.status === 'APPROVED' && (
                    <div className="flex items-center gap-2 border border-swiss-red bg-swiss-surface p-3 font-mono text-xs text-swiss-black">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-swiss-red" />
                      <span>
                        Claim Approved! Present your ID and reference code{' '}
                        <strong>{claim.found_item?.reference_code}</strong> at the custody desk to complete handover.
                      </span>
                    </div>
                  )}

                  {handover && (
                    <div className="border border-swiss-black bg-swiss-surface p-3 font-mono text-xs text-swiss-black">
                      <strong>Handover Completed:</strong>{' '}
                      {new Date(handover.handed_over_at).toLocaleString()} · Method:{' '}
                      {handover.verification_method}
                      {handover.notes ? ` · ${handover.notes}` : ''}
                    </div>
                  )}

                  {evidenceClaimId === claim.id && (
                    <form
                      onSubmit={(e) => void handleSubmitEvidence(e, claim.id)}
                      className="space-y-3 border border-swiss-black bg-swiss-surface p-4"
                    >
                      <textarea
                        rows={3}
                        value={additionalProof}
                        onChange={(e) => setAdditionalProof(e.target.value)}
                        placeholder="Provide requested details, serial numbers, or purchase proof..."
                        className="w-full border border-swiss-black bg-white p-2.5 text-sm"
                      />
                      <div className="flex flex-wrap items-center gap-3">
                        <label className="inline-flex cursor-pointer items-center gap-2 border border-swiss-black bg-white px-3 py-1.5 font-mono text-xs uppercase">
                          <ImagePlus className="h-3.5 w-3.5" />
                          <span>{additionalFile ? formatFileSize(additionalFile.size) : 'Attach Photo'}</span>
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            onChange={(e) => void handleEvidenceFile(e)}
                            className="sr-only"
                          />
                        </label>
                        <button
                          type="submit"
                          disabled={submittingEvidence}
                          className="inline-flex items-center gap-2 bg-swiss-red px-4 py-1.5 font-display text-xs font-semibold uppercase text-white"
                        >
                          {submittingEvidence && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                          <span>Submit Additional Evidence</span>
                        </button>
                      </div>
                    </form>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
      )}
    </div>
  );
}
