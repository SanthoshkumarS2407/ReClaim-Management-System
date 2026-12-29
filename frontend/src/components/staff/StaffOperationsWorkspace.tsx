import { FormEvent, useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  GitCompare,
  HelpCircle,
  Loader2,
  PackageCheck,
  RefreshCw,
  Search,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { extractApiErrorMessage } from '../../lib/api';
import {
  fetchAllLostReportsForOps,
  fetchClaims,
  fetchHandovers,
  fetchMatches,
  recomputeAllMatches,
  recordClaimHandover,
  reviewMatchDecision,
  reviewOwnershipClaim,
} from '../../lib/operationsApi';
import {
  LOST_ITEM_CATEGORIES,
  LOST_ITEM_STATUSES,
  LostItemRecord,
  LostItemStatus,
} from '../../types/lostItems';
import {
  CLAIM_STATUSES,
  ClaimRecord,
  ClaimStatus,
  HANDOVER_VERIFICATION_METHODS,
  HandoverRecord,
  HandoverVerificationMethod,
  MatchRecord,
  MatchStatus,
} from '../../types/operations';
import { CityCombobox } from '../map/CityCombobox';
import { AlertBanner } from '../ui/AlertBanner';
import { ItemImage } from '../ui/ItemImage';

export type WorkspaceTab = 'MATCHES' | 'CLAIMS' | 'HANDOVERS' | 'LOST_REPORTS';

interface StaffOperationsWorkspaceProps {
  refreshSignal: number;
  onDataUpdated: () => void;
  controlledTab?: WorkspaceTab;
}

export function StaffOperationsWorkspace({
  refreshSignal,
  onDataUpdated,
  controlledTab,
}: StaffOperationsWorkspaceProps) {
  const [internalTab, setInternalTab] = useState<WorkspaceTab>('MATCHES');
  const tab = controlledTab ?? internalTab;
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Matches state
  const [matches, setMatches] = useState<MatchRecord[]>([]);
  const [matchStatusFilter, setMatchStatusFilter] = useState<'ALL' | MatchStatus>('PENDING');
  const [loadingMatches, setLoadingMatches] = useState(false);
  const [recomputing, setRecomputing] = useState(false);
  const [reviewingMatchId, setReviewingMatchId] = useState<string | null>(null);
  const [matchNotesMap, setMatchNotesMap] = useState<Record<string, string>>({});

  // Claims state
  const [claims, setClaims] = useState<ClaimRecord[]>([]);
  const [claimStatusFilter, setClaimStatusFilter] = useState<'ALL' | ClaimStatus>('ALL');
  const [claimSearch, setClaimSearch] = useState('');
  const [loadingClaims, setLoadingClaims] = useState(false);
  const [activeClaimAction, setActiveClaimAction] = useState<{
    claimId: string;
    mode: 'REQUEST_EVIDENCE' | 'REJECT';
  } | null>(null);
  const [claimActionNote, setClaimActionNote] = useState('');
  const [processingClaimId, setProcessingClaimId] = useState<string | null>(null);

  // Handover state
  const [handovers, setHandovers] = useState<HandoverRecord[]>([]);
  const [approvedClaims, setApprovedClaims] = useState<ClaimRecord[]>([]);
  const [loadingHandovers, setLoadingHandovers] = useState(false);
  const [selectedClaimId, setSelectedClaimId] = useState('');
  const [foundRefInput, setFoundRefInput] = useState('');
  const [verificationMethod, setVerificationMethod] =
    useState<HandoverVerificationMethod>('ID_DOCUMENT');
  const [recipientIdRef, setRecipientIdRef] = useState('');
  const [verificationCode, setVerificationCode] = useState('');
  const [handoverNotes, setHandoverNotes] = useState('');
  const [submittingHandover, setSubmittingHandover] = useState(false);

  // Lost reports state
  const [lostReports, setLostReports] = useState<LostItemRecord[]>([]);
  const [lostSearch, setLostSearch] = useState('');
  const [lostCategoryFilter, setLostCategoryFilter] = useState('ALL');
  const [lostStatusFilter, setLostStatusFilter] = useState<'ALL' | LostItemStatus>('ALL');
  const [lostCityFilter, setLostCityFilter] = useState('');
  const [lostAreaFilter, setLostAreaFilter] = useState('');
  const [loadingLost, setLoadingLost] = useState(false);

  const loadMatches = useCallback(async () => {
    setLoadingMatches(true);
    try {
      const res = await fetchMatches({ status: matchStatusFilter, limit: 25 });
      setMatches(res.items);
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to load match candidates.'));
    } finally {
      setLoadingMatches(false);
    }
  }, [matchStatusFilter]);

  const loadClaims = useCallback(async () => {
    setLoadingClaims(true);
    try {
      const res = await fetchClaims({
        status: claimStatusFilter,
        search: claimSearch,
        limit: 25,
      });
      setClaims(res.items);
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to load ownership claims.'));
    } finally {
      setLoadingClaims(false);
    }
  }, [claimStatusFilter, claimSearch]);

  const loadHandovers = useCallback(async () => {
    setLoadingHandovers(true);
    try {
      const [hRes, approvedRes] = await Promise.all([
        fetchHandovers({ limit: 25 }),
        fetchClaims({ status: 'APPROVED', limit: 25 }),
      ]);
      setHandovers(hRes.items);
      setApprovedClaims(approvedRes.items);
      setSelectedClaimId((prev) => {
        if (prev && approvedRes.items.some((c) => c.id === prev)) return prev;
        return approvedRes.items[0]?.id ?? '';
      });
      if (approvedRes.items[0]?.found_item?.reference_code) {
        setFoundRefInput((prev) => prev || approvedRes.items[0].found_item!.reference_code);
      }
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to load handover queue.'));
    } finally {
      setLoadingHandovers(false);
    }
  }, []);

  const loadLostReports = useCallback(async () => {
    setLoadingLost(true);
    try {
      const items = await fetchAllLostReportsForOps({
        search: lostSearch,
        category: lostCategoryFilter,
        status: lostStatusFilter,
        city: lostCityFilter,
        area: lostAreaFilter,
      });
      setLostReports(items);
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to load lost item reports.'));
    } finally {
      setLoadingLost(false);
    }
  }, [lostAreaFilter, lostCategoryFilter, lostCityFilter, lostSearch, lostStatusFilter]);

  useEffect(() => {
    let active = true;
    const syncAll = async () => {
      try {
        const [mRes, cRes, hRes, approvedRes, lItems] = await Promise.all([
          fetchMatches({ status: matchStatusFilter, limit: 25 }),
          fetchClaims({ status: claimStatusFilter, search: claimSearch, limit: 25 }),
          fetchHandovers({ limit: 25 }),
          fetchClaims({ status: 'APPROVED', limit: 25 }),
          fetchAllLostReportsForOps({
            search: lostSearch,
            category: lostCategoryFilter,
            status: lostStatusFilter,
            city: lostCityFilter,
            area: lostAreaFilter,
          }),
        ]);
        if (!active) return;
        setMatches(mRes.items);
        setClaims(cRes.items);
        setHandovers(hRes.items);
        setApprovedClaims(approvedRes.items);
        setSelectedClaimId((prev) => {
          if (prev && approvedRes.items.some((c) => c.id === prev)) return prev;
          return approvedRes.items[0]?.id ?? '';
        });
        if (approvedRes.items[0]?.found_item?.reference_code) {
          setFoundRefInput((prev) => prev || approvedRes.items[0].found_item!.reference_code);
        }
        setLostReports(lItems);
      } catch (err) {
        if (active) {
          setError(extractApiErrorMessage(err, 'Failed to load staff operational data.'));
        }
      }
    };
    void syncAll();
    return () => {
      active = false;
    };
  }, [
    matchStatusFilter,
    claimStatusFilter,
    claimSearch,
    lostAreaFilter,
    lostCategoryFilter,
    lostCityFilter,
    lostSearch,
    lostStatusFilter,
    refreshSignal,
  ]);

  const handleRecomputeMatches = async () => {
    setRecomputing(true);
    setError(null);
    setNotice(null);
    try {
      const res = await recomputeAllMatches();
      setNotice(
        `Evaluated ${res.pairsEvaluated} lost/found pairs (${res.candidatesUpserted} credible matches updated).`,
      );
      await loadMatches();
      onDataUpdated();
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to recompute matches.'));
    } finally {
      setRecomputing(false);
    }
  };

  const handleMatchDecision = async (
    matchId: string,
    status: 'CONFIRMED' | 'REJECTED',
  ) => {
    setReviewingMatchId(matchId);
    setError(null);
    setNotice(null);
    try {
      const updated = await reviewMatchDecision(matchId, {
        status,
        reviewNotes: matchNotesMap[matchId]?.trim() || undefined,
      });
      setNotice(`Match ${updated.id.slice(0, 8)} marked ${updated.status}.`);
      await loadMatches();
      onDataUpdated();
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to review match.'));
    } finally {
      setReviewingMatchId(null);
    }
  };

  const handleApproveClaim = async (claim: ClaimRecord) => {
    setProcessingClaimId(claim.id);
    setError(null);
    setNotice(null);
    try {
      const updated = await reviewOwnershipClaim(claim.id, {
        action: 'APPROVE',
        reviewNotes: 'Verified ownership proof during staff review.',
      });
      setNotice(
        `Claim ${updated.claim_code} APPROVED. Item ${updated.found_item?.reference_code} is ready for handover.`,
      );
      await Promise.all([loadClaims(), loadHandovers()]);
      onDataUpdated();
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to approve claim.'));
    } finally {
      setProcessingClaimId(null);
    }
  };

  const handleSubmitClaimModalAction = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!activeClaimAction) return;
    if (claimActionNote.trim().length < 5) {
      setError('Provide at least 5 characters explaining your decision or request.');
      return;
    }

    setProcessingClaimId(activeClaimAction.claimId);
    setError(null);
    setNotice(null);
    try {
      const updated = await reviewOwnershipClaim(activeClaimAction.claimId, {
        action: activeClaimAction.mode,
        ...(activeClaimAction.mode === 'REQUEST_EVIDENCE'
          ? { reviewNotes: claimActionNote }
          : { rejectionReason: claimActionNote }),
      });
      setNotice(`Claim ${updated.claim_code} updated to ${updated.status}.`);
      setActiveClaimAction(null);
      setClaimActionNote('');
      await Promise.all([loadClaims(), loadHandovers()]);
      onDataUpdated();
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to record claim decision.'));
    } finally {
      setProcessingClaimId(null);
    }
  };

  const handleSelectApprovedClaim = (claimId: string) => {
    setSelectedClaimId(claimId);
    const chosen = approvedClaims.find((c) => c.id === claimId);
    setFoundRefInput(chosen?.found_item?.reference_code ?? '');
  };

  const handleSubmitHandover = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!selectedClaimId || submittingHandover) return;
    setError(null);
    setNotice(null);
    setSubmittingHandover(true);

    try {
      const created = await recordClaimHandover({
        claimId: selectedClaimId,
        foundItemReferenceCode: foundRefInput.trim(),
        verificationMethod,
        recipientIdReference: recipientIdRef.trim() || undefined,
        verificationCode: verificationCode.trim() || undefined,
        notes: handoverNotes.trim() || undefined,
      });
      setNotice(
        `Handover completed for ${created.found_item?.reference_code} (Claim ${created.claim?.claim_code}). Item marked RETURNED and lost report marked RECOVERED.`,
      );
      setRecipientIdRef('');
      setVerificationCode('');
      setHandoverNotes('');
      await Promise.all([loadHandovers(), loadClaims(), loadLostReports()]);
      onDataUpdated();
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to record handover.'));
    } finally {
      setSubmittingHandover(false);
    }
  };

  const TABS: Array<{ id: WorkspaceTab; label: string; count: number }> = [
    { id: 'MATCHES', label: 'Match Review', count: matches.length },
    { id: 'CLAIMS', label: 'Claims Queue', count: claims.length },
    { id: 'HANDOVERS', label: 'Handovers', count: approvedClaims.length },
    { id: 'LOST_REPORTS', label: 'Lost Reports', count: lostReports.length },
  ];

  return (
    <section className="min-w-0 space-y-6 border border-swiss-black bg-white p-4 sm:p-6">
      <div className="flex flex-col gap-4 border-b border-swiss-line pb-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-2">
          <ClipboardCheck className="h-4 w-4 shrink-0 text-swiss-red" />
          <h2 className="font-display text-sm font-bold uppercase tracking-[0.14em] text-swiss-black">
            Staff Verification &amp; Recovery Operations
          </h2>
        </div>

        {!controlledTab && (
          <div className="flex flex-wrap gap-2">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setInternalTab(t.id)}
                className={`border px-3 py-1.5 font-mono text-xs uppercase ${
                  tab === t.id
                    ? 'border-swiss-red bg-swiss-red text-white'
                    : 'border-swiss-black bg-white text-swiss-black hover:bg-swiss-surface'
                }`}
              >
                {t.label} ({t.count})
              </button>
            ))}
          </div>
        )}
      </div>

      {error && <AlertBanner variant="error" message={error} />}
      {notice && <AlertBanner variant="success" message={notice} />}

      {tab === 'MATCHES' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <select
              aria-label="Filter matches by status"
              value={matchStatusFilter}
              onChange={(e) => setMatchStatusFilter(e.target.value as 'ALL' | MatchStatus)}
              className="border border-swiss-black bg-white px-3 py-2 font-mono text-xs uppercase"
            >
              <option value="PENDING">PENDING</option>
              <option value="CONFIRMED">CONFIRMED</option>
              <option value="REJECTED">REJECTED</option>
              <option value="ALL">ALL</option>
            </select>

            <button
              type="button"
              disabled={recomputing}
              onClick={() => void handleRecomputeMatches()}
              className="inline-flex items-center gap-2 border border-swiss-black bg-swiss-black px-4 py-2 font-display text-xs font-semibold uppercase tracking-wider text-white hover:bg-swiss-red disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${recomputing ? 'animate-spin' : ''}`} />
              <span>{recomputing ? 'Evaluating Pairs...' : 'Recompute Weighted Matches'}</span>
            </button>
          </div>

          {loadingMatches ? (
            <p className="font-mono text-xs text-swiss-muted">Loading match candidates...</p>
          ) : matches.length === 0 ? (
            <p className="border border-swiss-line bg-swiss-surface p-4 font-mono text-xs text-swiss-muted">
              No {matchStatusFilter === 'ALL' ? '' : matchStatusFilter} match records found.
            </p>
          ) : (
            <div className="space-y-4">
              {matches.map((m) => {
                const pct = Math.round(Number(m.similarity_score) * 100);
                const busy = reviewingMatchId === m.id;
                return (
                  <article
                    key={m.id}
                    className="space-y-3 border border-swiss-black bg-swiss-surface p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <GitCompare className="h-4 w-4 text-swiss-red" />
                        <span className="bg-swiss-red px-2 py-0.5 font-mono text-[11px] font-bold text-white">
                          {pct}% SCORE ({m.match_source})
                        </span>
                        {typeof m.match_reasons?.signals?.location?.distanceKm === 'number' && (
                          <span className="border border-swiss-black bg-white px-2 py-0.5 font-mono text-[10px] font-bold uppercase">
                            {m.match_reasons.signals.location.distanceKm} km apart
                          </span>
                        )}
                        <span className="border border-swiss-black bg-white px-2 py-0.5 font-mono text-[10px] font-bold uppercase">
                          {m.status}
                        </span>
                      </div>
                      <span className="font-mono text-[11px] text-swiss-muted">
                        Updated {new Date(m.updated_at).toLocaleString()}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                      <div className="flex items-start gap-3 border border-swiss-line bg-white p-3 text-xs">
                        <ItemImage
                          src={
                            m.lost_item?.thumbnail_urls?.[0] ??
                            m.lost_item?.signed_image_urls?.[0]
                          }
                          alt={m.lost_item?.title ?? 'Lost item'}
                          category={m.lost_item?.category}
                          titleHint={m.lost_item?.title}
                          compact
                          fit="contain"
                          zoomable
                          fullUrls={m.lost_item?.signed_image_urls}
                          lightboxTitle={m.lost_item?.title}
                          lightboxSubtitle={`LOST · ${m.lost_item?.reference_code ?? ''}`}
                          className="h-16 w-16 shrink-0 border border-swiss-line bg-swiss-surface p-0.5"
                          emptyLabel="No img"
                        />
                        <div className="min-w-0">
                          <p className="font-mono text-[10px] uppercase text-swiss-red">
                            Lost Report · {m.lost_item?.reference_code}
                          </p>
                          <p className="mt-1 font-display text-sm font-bold text-swiss-black">
                            {m.lost_item?.title}
                          </p>
                          <p className="mt-1 text-swiss-ink">{m.lost_item?.description}</p>
                          <p className="mt-1.5 font-mono text-[11px] text-swiss-muted">
                            {m.lost_item?.category} · {m.lost_item?.lost_location}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-start gap-3 border border-swiss-line bg-white p-3 text-xs">
                        <ItemImage
                          src={
                            m.found_item?.thumbnail_urls?.[0] ??
                            m.found_item?.signed_image_urls?.[0]
                          }
                          alt={m.found_item?.title ?? 'Found item'}
                          category={m.found_item?.category}
                          titleHint={m.found_item?.title}
                          compact
                          fit="contain"
                          zoomable
                          fullUrls={m.found_item?.signed_image_urls}
                          lightboxTitle={m.found_item?.title}
                          lightboxSubtitle={`FOUND · ${m.found_item?.reference_code ?? ''}`}
                          className="h-16 w-16 shrink-0 border border-swiss-line bg-swiss-surface p-0.5"
                          emptyLabel="No img"
                        />
                        <div className="min-w-0">
                          <p className="font-mono text-[10px] uppercase text-swiss-black">
                            Found Item · {m.found_item?.reference_code}
                          </p>
                          <p className="mt-1 font-display text-sm font-bold text-swiss-black">
                            {m.found_item?.title}
                          </p>
                          <p className="mt-1 text-swiss-ink">{m.found_item?.description}</p>
                          <p className="mt-1.5 font-mono text-[11px] text-swiss-muted">
                            {m.found_item?.category} · {m.found_item?.found_location}
                          </p>
                        </div>
                      </div>
                    </div>

                    {m.match_reasons?.reasons && (
                      <ul className="space-y-1 font-mono text-[11px] text-swiss-ink">
                        {m.match_reasons.reasons.map((r) => (
                          <li key={r}>• {r}</li>
                        ))}
                      </ul>
                    )}

                    {m.status === 'PENDING' && (
                      <div className="flex flex-col gap-2 pt-2 sm:flex-row sm:items-center">
                        <input
                          type="text"
                          value={matchNotesMap[m.id] ?? ''}
                          onChange={(e) =>
                            setMatchNotesMap((prev) => ({ ...prev, [m.id]: e.target.value }))
                          }
                          placeholder="Optional verification notes..."
                          className="flex-1 border border-swiss-black bg-white px-3 py-1.5 text-xs"
                        />
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleMatchDecision(m.id, 'CONFIRMED')}
                          className="inline-flex items-center gap-1.5 bg-swiss-red px-3.5 py-1.5 font-display text-xs font-semibold uppercase text-white hover:bg-swiss-red-dark disabled:opacity-60"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>Confirm Match</span>
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleMatchDecision(m.id, 'REJECTED')}
                          className="inline-flex items-center gap-1.5 border border-swiss-black bg-white px-3.5 py-1.5 font-display text-xs font-semibold uppercase text-swiss-black hover:bg-swiss-surface disabled:opacity-60"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          <span>Reject</span>
                        </button>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tab === 'CLAIMS' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-swiss-muted" />
              <input
                type="search"
                value={claimSearch}
                onChange={(e) => setClaimSearch(e.target.value)}
                placeholder="Search claim code or proof text..."
                className="w-full border border-swiss-black bg-white py-2 pl-9 pr-3 text-sm"
              />
            </div>

            <select
              aria-label="Filter claims by status"
              value={claimStatusFilter}
              onChange={(e) => setClaimStatusFilter(e.target.value as 'ALL' | ClaimStatus)}
              className="border border-swiss-black bg-white px-3 py-2 font-mono text-xs uppercase"
            >
              <option value="ALL">ALL CLAIM STATUSES</option>
              {CLAIM_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          {loadingClaims ? (
            <p className="font-mono text-xs text-swiss-muted">Loading claims queue...</p>
          ) : claims.length === 0 ? (
            <p className="border border-swiss-line bg-swiss-surface p-4 font-mono text-xs text-swiss-muted">
              No ownership claims matched your filters.
            </p>
          ) : (
            <div className="space-y-4">
              {claims.map((claim) => {
                const canReview =
                  claim.status === 'PENDING' || claim.status === 'UNDER_REVIEW';
                const busy = processingClaimId === claim.id;

                return (
                  <article
                    key={claim.id}
                    className="space-y-3 border border-swiss-black bg-swiss-surface p-4"
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex items-start gap-3">
                        <ItemImage
                          src={
                            claim.found_item?.thumbnail_urls?.[0] ??
                            claim.found_item?.signed_image_urls?.[0]
                          }
                          alt={claim.found_item?.title ?? 'Claimed found item'}
                          category={claim.found_item?.category}
                          titleHint={claim.found_item?.title}
                          compact
                          fit="contain"
                          zoomable
                          fullUrls={claim.found_item?.signed_image_urls}
                          lightboxTitle={claim.found_item?.title}
                          lightboxSubtitle={`FOUND · ${claim.found_item?.reference_code ?? ''}`}
                          className="h-14 w-14 shrink-0 border border-swiss-black bg-white p-0.5"
                          emptyLabel="No img"
                        />
                        <div>
                          <span className="font-mono text-xs font-bold text-swiss-red">
                            {claim.claim_code}
                          </span>{' '}
                          <span className="border border-swiss-black bg-white px-2 py-0.5 font-mono text-[10px] font-bold uppercase">
                            {claim.status}
                          </span>
                          <h3 className="mt-1 font-display text-base font-bold text-swiss-black">
                            Item: {claim.found_item?.reference_code} — {claim.found_item?.title}
                          </h3>
                          <p className="font-mono text-xs text-swiss-muted">
                            Claimant: {claim.claimant_profile?.full_name} (
                            {claim.claimant_profile?.email})
                            {claim.claimant_contact_phone
                              ? ` · ${claim.claimant_contact_phone}`
                              : ''}
                          </p>
                        </div>
                      </div>

                      {canReview && (
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleApproveClaim(claim)}
                            className="inline-flex items-center gap-1.5 bg-swiss-red px-3 py-1.5 font-display text-xs font-semibold uppercase text-white hover:bg-swiss-red-dark disabled:opacity-60"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>Approve</span>
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              setActiveClaimAction({
                                claimId: claim.id,
                                mode: 'REQUEST_EVIDENCE',
                              });
                              setClaimActionNote('');
                            }}
                            className="inline-flex items-center gap-1.5 border border-swiss-black bg-white px-3 py-1.5 font-display text-xs font-semibold uppercase hover:bg-swiss-surface"
                          >
                            <HelpCircle className="h-3.5 w-3.5 text-swiss-red" />
                            <span>Request Evidence</span>
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              setActiveClaimAction({
                                claimId: claim.id,
                                mode: 'REJECT',
                              });
                              setClaimActionNote('');
                            }}
                            className="inline-flex items-center gap-1.5 border border-swiss-red bg-white px-3 py-1.5 font-display text-xs font-semibold uppercase text-swiss-red hover:bg-swiss-red hover:text-white"
                          >
                            <ShieldAlert className="h-3.5 w-3.5" />
                            <span>Reject</span>
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="border border-swiss-line bg-white p-3 text-xs text-swiss-ink">
                      <p className="font-mono text-[10px] uppercase text-swiss-muted">
                        Submitted Ownership Proof
                      </p>
                      <p className="mt-1 whitespace-pre-wrap">{claim.ownership_proof}</p>
                    </div>

                    {claim.signed_document_urls.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {claim.signed_document_urls.map((url, idx) => (
                          <ItemImage
                            key={url}
                            src={url}
                            alt={`Claim evidence #${idx + 1}`}
                            fit="contain"
                            zoomable
                            fullUrls={claim.signed_document_urls}
                            lightboxTitle={`Evidence · ${claim.claim_code}`}
                            lightboxSubtitle={claim.found_item?.title}
                            className="h-16 w-16 border border-swiss-black bg-white p-0.5"
                          />
                        ))}
                      </div>
                    )}

                    {activeClaimAction?.claimId === claim.id && (
                      <form
                        onSubmit={(e) => void handleSubmitClaimModalAction(e)}
                        className="space-y-3 border border-swiss-black bg-white p-4"
                      >
                        <label className="block font-display text-xs font-semibold uppercase">
                          {activeClaimAction.mode === 'REQUEST_EVIDENCE'
                            ? 'Specify Additional Evidence Required *'
                            : 'Rejection Reason (Required) *'}
                        </label>
                        <textarea
                          rows={2}
                          value={claimActionNote}
                          onChange={(e) => setClaimActionNote(e.target.value)}
                          className="w-full border border-swiss-black p-2 text-sm"
                        />
                        <div className="flex gap-2">
                          <button
                            type="submit"
                            disabled={busy}
                            className="bg-swiss-black px-4 py-1.5 font-display text-xs font-semibold uppercase text-white hover:bg-swiss-red"
                          >
                            {busy ? 'Saving...' : 'Confirm Decision'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setActiveClaimAction(null)}
                            className="border border-swiss-black px-4 py-1.5 font-display text-xs font-semibold uppercase"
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
        </div>
      )}

      {tab === 'HANDOVERS' && (
        <div className="space-y-6">
          <div className="border border-swiss-black bg-swiss-surface p-5">
            <div className="flex items-center gap-2 border-b border-swiss-line pb-3">
              <PackageCheck className="h-4 w-4 text-swiss-red" />
              <h3 className="font-display text-xs font-bold uppercase tracking-[0.14em]">
                Record Physical Item Handover
              </h3>
            </div>

            {loadingHandovers ? (
              <p className="mt-4 font-mono text-xs text-swiss-muted">Loading approved claims...</p>
            ) : approvedClaims.length === 0 ? (
              <p className="mt-4 font-mono text-xs text-swiss-muted">
                No APPROVED claims currently awaiting physical handover.
              </p>
            ) : (
              <form onSubmit={(e) => void handleSubmitHandover(e)} className="mt-4 space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="handover-claim"
                      className="block font-display text-xs font-semibold uppercase"
                    >
                      Approved Claim *
                    </label>
                    <select
                      id="handover-claim"
                      value={selectedClaimId}
                      onChange={(e) => handleSelectApprovedClaim(e.target.value)}
                      className="w-full border border-swiss-black bg-white px-3 py-2 text-sm"
                    >
                      {approvedClaims.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.claim_code} — {c.claimant_profile?.full_name} (
                          {c.found_item?.reference_code})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="handover-ref-code"
                      className="block font-display text-xs font-semibold uppercase"
                    >
                      Verify Found Item Reference Code *
                    </label>
                    <input
                      id="handover-ref-code"
                      type="text"
                      required
                      value={foundRefInput}
                      onChange={(e) => setFoundRefInput(e.target.value)}
                      placeholder="FND-YYYYMMDD-XXXXXX"
                      className="w-full border border-swiss-black bg-white px-3 py-2 font-mono text-sm"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="handover-method"
                      className="block font-display text-xs font-semibold uppercase"
                    >
                      Verification Method *
                    </label>
                    <select
                      id="handover-method"
                      value={verificationMethod}
                      onChange={(e) =>
                        setVerificationMethod(e.target.value as HandoverVerificationMethod)
                      }
                      className="w-full border border-swiss-black bg-white px-3 py-2 font-mono text-sm"
                    >
                      {HANDOVER_VERIFICATION_METHODS.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="handover-id-ref"
                      className="block font-display text-xs font-semibold uppercase"
                    >
                      Recipient ID Reference
                    </label>
                    <input
                      id="handover-id-ref"
                      type="text"
                      value={recipientIdRef}
                      onChange={(e) => setRecipientIdRef(e.target.value)}
                      placeholder="e.g., Student ID ending 4421"
                      className="w-full border border-swiss-black bg-white px-3 py-2 text-sm"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="handover-code"
                      className="block font-display text-xs font-semibold uppercase"
                    >
                      OTP / QR Confirmation Code
                    </label>
                    <input
                      id="handover-code"
                      type="text"
                      value={verificationCode}
                      onChange={(e) => setVerificationCode(e.target.value)}
                      placeholder="Optional security token"
                      className="w-full border border-swiss-black bg-white px-3 py-2 text-sm"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="handover-notes"
                      className="block font-display text-xs font-semibold uppercase"
                    >
                      Verification Notes
                    </label>
                    <input
                      id="handover-notes"
                      type="text"
                      value={handoverNotes}
                      onChange={(e) => setHandoverNotes(e.target.value)}
                      placeholder="Condition verified in person"
                      className="w-full border border-swiss-black bg-white px-3 py-2 text-sm"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submittingHandover}
                  className="inline-flex items-center gap-2 bg-swiss-red px-5 py-2.5 font-display text-xs font-semibold uppercase tracking-wider text-white hover:bg-swiss-red-dark disabled:opacity-60"
                >
                  {submittingHandover && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>Complete Physical Handover</span>
                </button>
              </form>
            )}
          </div>

          <div className="space-y-3">
            <h3 className="font-display text-xs font-bold uppercase tracking-[0.14em]">
              Completed &amp; Logged Handovers ({handovers.length})
            </h3>
            {handovers.length === 0 ? (
              <p className="font-mono text-xs text-swiss-muted">No handovers recorded yet.</p>
            ) : (
              <div className="w-full min-w-0 overflow-x-auto border border-swiss-black">
                <table className="min-w-full divide-y divide-swiss-black text-left text-xs">
                <thead className="bg-swiss-surface font-mono uppercase">
                  <tr>
                    <th className="px-3 py-2.5">Photo</th>
                    <th className="px-3 py-2.5">Found Item</th>
                    <th className="px-3 py-2.5">Claim</th>
                    <th className="px-3 py-2.5">Recipient</th>
                    <th className="px-3 py-2.5">Method</th>
                    <th className="px-3 py-2.5">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-swiss-line bg-white">
                  {handovers.map((h) => (
                    <tr key={h.id}>
                      <td className="px-3 py-2">
                        <ItemImage
                          src={
                            h.found_item?.thumbnail_urls?.[0] ??
                            h.found_item?.signed_image_urls?.[0]
                          }
                          alt={h.found_item?.title ?? 'Handover item'}
                          category={h.found_item?.category}
                          titleHint={h.found_item?.title}
                          compact
                          fit="contain"
                          zoomable
                          fullUrls={h.found_item?.signed_image_urls}
                          lightboxTitle={h.found_item?.title}
                          lightboxSubtitle={`HANDOVER · ${h.found_item?.reference_code ?? ''}`}
                          className="h-12 w-12 border border-swiss-line bg-swiss-surface p-0.5"
                          emptyLabel="No img"
                        />
                      </td>
                      <td className="px-3 py-2.5 font-mono">
                        {h.found_item?.reference_code} · {h.found_item?.title}
                      </td>
                        <td className="px-3 py-2.5 font-mono text-swiss-red">
                          {h.claim?.claim_code}
                        </td>
                        <td className="px-3 py-2.5">
                          {h.recipient_profile?.full_name} ({h.recipient_profile?.email})
                        </td>
                        <td className="px-3 py-2.5 font-mono">
                          {h.verification_method}
                          {h.recipient_id_reference ? ` (${h.recipient_id_reference})` : ''}
                        </td>
                        <td className="px-3 py-2.5 font-mono">
                          {new Date(h.handed_over_at).toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'LOST_REPORTS' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
            <div className="relative lg:col-span-4">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-swiss-muted" />
              <input
                type="search"
                value={lostSearch}
                onChange={(e) => setLostSearch(e.target.value)}
                placeholder="Search lost reports by code, title, location..."
                className="w-full border border-swiss-black bg-white py-2 pl-9 pr-3 text-sm"
              />
            </div>

            <div className="lg:col-span-2">
              <select
                aria-label="Filter staff lost reports by category"
                value={lostCategoryFilter}
                onChange={(e) => setLostCategoryFilter(e.target.value)}
                className="w-full border border-swiss-black bg-white px-3 py-2 text-sm focus:border-swiss-red focus:outline-none"
              >
                <option value="ALL">All Categories</option>
                {LOST_ITEM_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-2">
              <select
                aria-label="Filter staff lost reports by status"
                value={lostStatusFilter}
                onChange={(e) =>
                  setLostStatusFilter(e.target.value as 'ALL' | LostItemStatus)
                }
                className="w-full border border-swiss-black bg-white px-3 py-2 text-sm focus:border-swiss-red focus:outline-none"
              >
                <option value="ALL">All Statuses</option>
                {LOST_ITEM_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-2">
              <CityCombobox
                value={lostCityFilter}
                onChange={(cityName) => setLostCityFilter(cityName)}
                placeholder="Filter by city..."
                ariaLabel="Filter lost reports by city"
              />
            </div>

            <div className="lg:col-span-2">
              <input
                type="text"
                value={lostAreaFilter}
                onChange={(e) => setLostAreaFilter(e.target.value)}
                placeholder="Filter by area / landmark..."
                aria-label="Filter lost reports by area"
                className="w-full border border-swiss-black bg-white px-3 py-2 text-sm focus:border-swiss-red focus:outline-none"
              />
            </div>
          </div>

          {loadingLost ? (
            <p className="font-mono text-xs text-swiss-muted">Loading lost reports...</p>
          ) : lostReports.length === 0 ? (
            <p className="border border-swiss-line bg-swiss-surface p-4 font-mono text-xs text-swiss-muted">
              No lost item reports found.
            </p>
          ) : (
            <>
              {/* Mobile card layout for Staff Lost Reports */}
              <div className="space-y-3 md:hidden">
                {lostReports.map((lr) => (
                  <article
                    key={lr.id}
                    className="space-y-2.5 border border-swiss-black bg-swiss-surface p-4 text-xs"
                  >
                    <div className="flex items-start gap-3">
                      <ItemImage
                        src={lr.thumbnail_urls?.[0] ?? lr.signed_image_urls[0]}
                        alt={lr.title}
                        category={lr.category}
                        titleHint={lr.title}
                        compact
                        fit="contain"
                        zoomable
                        fullUrls={lr.signed_image_urls}
                        lightboxTitle={lr.title}
                        lightboxSubtitle={`LOST · ${lr.reference_code}`}
                        className="h-14 w-14 shrink-0 border border-swiss-line bg-white p-0.5"
                        emptyLabel="No img"
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          <span className="font-mono font-bold text-swiss-red">
                            {lr.reference_code}
                          </span>
                          <span className="border border-swiss-black bg-white px-2 py-0.5 font-mono text-[10px] font-bold">
                            {lr.status}
                          </span>
                        </div>
                        <p className="font-display text-sm font-bold text-swiss-black">
                          {lr.title}
                        </p>
                        <p className="font-mono text-[11px] text-swiss-muted">
                          {lr.category}
                          {lr.brand ? ` · ${lr.brand}` : ''}
                          {lr.color ? ` · ${lr.color}` : ''}
                        </p>
                      </div>
                    </div>
                    <div className="space-y-1 border-t border-swiss-line pt-2 text-[11px] text-swiss-muted">
                      <p className="text-swiss-black">Last seen: {lr.lost_location}</p>
                      <p className="font-mono">{new Date(lr.lost_at).toLocaleString()}</p>
                      <p className="break-all">
                        Reporter: {lr.reporter_profile?.full_name ?? 'User'} ({lr.reporter_profile?.email ?? ''})
                      </p>
                    </div>
                  </article>
                ))}
              </div>

              {/* Desktop/Tablet table view for Staff Lost Reports */}
              <div className="hidden w-full min-w-0 overflow-x-auto border border-swiss-black md:block">
                <table className="min-w-full divide-y divide-swiss-black text-left text-xs">
                <thead className="bg-swiss-surface font-mono uppercase">
                  <tr>
                    <th className="px-3 py-2.5">Photo</th>
                    <th className="px-3 py-2.5">Reference</th>
                    <th className="px-3 py-2.5">Item</th>
                    <th className="px-3 py-2.5">Last Seen &amp; Date</th>
                    <th className="px-3 py-2.5">Reporter</th>
                    <th className="px-3 py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-swiss-line bg-white">
                  {lostReports.map((lr) => (
                    <tr key={lr.id}>
                      <td className="px-3 py-2.5">
                        <ItemImage
                          src={lr.thumbnail_urls?.[0] ?? lr.signed_image_urls[0]}
                          alt={lr.title}
                          category={lr.category}
                          titleHint={lr.title}
                          compact
                          fit="contain"
                          zoomable
                          fullUrls={lr.signed_image_urls}
                          lightboxTitle={lr.title}
                          lightboxSubtitle={`LOST · ${lr.reference_code}`}
                          className="h-12 w-12 border border-swiss-line bg-swiss-surface p-0.5"
                          emptyLabel="No img"
                        />
                      </td>
                      <td className="px-3 py-2.5 font-mono font-bold text-swiss-red">
                        {lr.reference_code}
                      </td>
                      <td className="px-3 py-2.5">
                        <p className="font-semibold text-swiss-black">{lr.title}</p>
                        <p className="font-mono text-[11px] text-swiss-muted">
                          {lr.category}
                          {lr.brand ? ` · ${lr.brand}` : ''}
                          {lr.color ? ` · ${lr.color}` : ''}
                        </p>
                      </td>
                      <td className="px-3 py-2.5">
                        <p>{lr.lost_location}</p>
                        {(lr.city || lr.area || lr.landmark) && (
                          <p className="font-mono text-[10px] text-swiss-muted">
                            {[lr.landmark, lr.area, lr.city, lr.pincode].filter(Boolean).join(', ')}
                          </p>
                        )}
                        <p className="font-mono text-[11px] text-swiss-muted">
                          {new Date(lr.lost_at).toLocaleString()}
                        </p>
                      </td>
                      <td className="px-3 py-2.5">
                        {lr.reporter_profile?.full_name ?? 'User'} (
                        {lr.reporter_profile?.email ?? ''})
                      </td>
                      <td className="px-3 py-2.5 font-mono font-bold">{lr.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}
