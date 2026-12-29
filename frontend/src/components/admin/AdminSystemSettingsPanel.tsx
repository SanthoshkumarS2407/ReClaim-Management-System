import { useCallback, useEffect, useState } from 'react';
import { Cloud, Database, Loader2, RefreshCw, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../context/useAuth';
import { extractApiErrorMessage } from '../../lib/api';
import {
  fetchAdminMediaStatus,
  removeDemoDatasetApi,
  seedDemoDatasetApi,
  triggerLegacyMediaMigration,
} from '../../lib/operationsApi';
import { DashboardPayload, isDemoProfile } from '../../types/auth';
import {
  LegacyMigrationResult,
  MediaStorageOverview,
} from '../../types/operations';
import { AlertBanner } from '../ui/AlertBanner';

interface AdminSystemSettingsPanelProps {
  smtpStatus?: DashboardPayload['smtpStatus'];
}

export function AdminSystemSettingsPanel({
  smtpStatus,
}: AdminSystemSettingsPanelProps) {
  const { profile } = useAuth();
  const isDemoAdmin = isDemoProfile(profile);

  const [mediaOverview, setMediaOverview] = useState<MediaStorageOverview | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [migrating, setMigrating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [migrationReport, setMigrationReport] =
    useState<LegacyMigrationResult | null>(null);
  const [demoActionBusy, setDemoActionBusy] = useState(false);
  const [demoNotice, setDemoNotice] = useState<string | null>(null);

  const loadMediaOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchAdminMediaStatus();
      setMediaOverview(data);
    } catch (err) {
      setError(
        extractApiErrorMessage(err, 'Failed to inspect media storage status.'),
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const data = await fetchAdminMediaStatus();
        if (active) {
          setMediaOverview(data);
          setError(null);
        }
      } catch (err) {
        if (active) {
          setError(
            extractApiErrorMessage(err, 'Failed to inspect media storage status.'),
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

  const handleMigration = async (dryRun: boolean) => {
    setMigrating(true);
    setError(null);
    try {
      const result = await triggerLegacyMediaMigration({ dryRun, limit: 25 });
      setMigrationReport(result);
      await loadMediaOverview();
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Media migration action failed.'));
    } finally {
      setMigrating(false);
    }
  };

  return (
    <div className="min-w-0 space-y-6">
      <section className="min-w-0 space-y-5 border border-swiss-black bg-white p-4 sm:p-6">
        <div className="flex flex-col gap-3 border-b border-swiss-line pb-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-start gap-2 sm:items-center">
            <Cloud className="mt-0.5 h-4 w-4 shrink-0 text-swiss-red sm:mt-0" />
            <div className="min-w-0">
              <h2 className="font-display text-sm font-bold uppercase tracking-[0.14em] text-swiss-black">
                Cloudinary Media Integration &amp; Safe Migration
              </h2>
              <p className="font-mono text-[11px] text-swiss-muted">
                Backend-only Cloudinary SDK with legacy Supabase Storage backward compatibility
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={() => void loadMediaOverview()}
            className="inline-flex min-h-[40px] w-full items-center justify-center gap-2 border border-swiss-black px-3 py-1.5 font-mono text-xs uppercase hover:bg-swiss-surface disabled:opacity-60 sm:w-auto"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        {error && <AlertBanner variant="error" message={error} />}

        {mediaOverview && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4">
              <div className="min-w-0 border border-swiss-black bg-swiss-surface p-4">
                <p className="font-mono text-[10px] uppercase text-swiss-muted">
                  Cloudinary SDK
                </p>
                <p
                  className={`mt-1 break-words font-display text-sm font-bold uppercase ${
                    mediaOverview.cloudinary.configured
                      ? 'text-swiss-black'
                      : 'text-swiss-red'
                  }`}
                >
                  {mediaOverview.cloudinary.configured
                    ? `Active (${mediaOverview.cloudinary.cloudName})`
                    : 'Not Configured'}
                </p>
              </div>
              <div className="min-w-0 border border-swiss-black bg-white p-4">
                <p className="font-mono text-[10px] uppercase text-swiss-muted">
                  Cloudinary Assets
                </p>
                <p className="mt-1 font-display text-2xl font-bold text-swiss-black">
                  {mediaOverview.counts.cloudinaryAssets}
                </p>
              </div>
              <div className="min-w-0 border border-swiss-black bg-white p-4">
                <p className="font-mono text-[10px] uppercase text-swiss-muted">
                  Legacy Supabase Assets
                </p>
                <p className="mt-1 font-display text-2xl font-bold text-swiss-black">
                  {mediaOverview.counts.legacySupabaseAssets}
                </p>
              </div>
              <div className="min-w-0 border border-swiss-black bg-white p-4">
                <p className="font-mono text-[10px] uppercase text-swiss-muted">
                  Pending Records
                </p>
                <p className="mt-1 font-display text-2xl font-bold text-swiss-red">
                  {mediaOverview.counts.recordsWithLegacyAssets}
                </p>
              </div>
            </div>

            {!mediaOverview.cloudinary.configured && (
              <AlertBanner
                variant="info"
                message="Cloudinary credentials are missing in backend/.env (CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET). Existing Supabase Storage signed images continue working safely until Cloudinary credentials are configured."
              />
            )}

            <div className="border border-swiss-line bg-swiss-surface p-4 text-xs">
              <p className="font-display font-bold uppercase tracking-wider text-swiss-black">
                Configured Upload Folders
              </p>
              <ul className="mt-2 space-y-1 break-all font-mono text-[11px] text-swiss-ink">
                <li>Lost items: {mediaOverview.cloudinary.folders.lostItems}/</li>
                <li>Found items: {mediaOverview.cloudinary.folders.foundItems}/</li>
                <li>Claim evidence: {mediaOverview.cloudinary.folders.claimEvidence}/</li>
              </ul>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
              <button
                type="button"
                disabled={
                  migrating || !mediaOverview.cloudinary.configured || isDemoAdmin
                }
                onClick={() => void handleMigration(true)}
                className="min-h-[42px] w-full border border-swiss-black bg-white px-4 py-2 font-display text-xs font-semibold uppercase tracking-[0.12em] text-swiss-black hover:bg-swiss-surface disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
              >
                Dry-Run Legacy Scan
              </button>

              <button
                type="button"
                disabled={
                  migrating ||
                  !mediaOverview.cloudinary.configured ||
                  mediaOverview.counts.recordsWithLegacyAssets === 0 ||
                  isDemoAdmin
                }
                onClick={() => void handleMigration(false)}
                className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 bg-swiss-red px-4 py-2 font-display text-xs font-semibold uppercase tracking-[0.12em] text-white hover:bg-swiss-red-dark disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
              >
                {migrating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Migrate Legacy Images to Cloudinary (Preserve Originals)</span>
              </button>
            </div>

            {migrationReport && (
              <div className="break-words border border-swiss-black bg-swiss-surface p-4 font-mono text-xs text-swiss-black">
                <p>
                  {migrationReport.dryRun ? 'Dry-Run Report' : 'Migration Result'} ·
                  Scanned: {migrationReport.scanned}, Migrated: {migrationReport.migrated},
                  Verified HTTP 200: {migrationReport.verified}, Original Supabase files retained:{' '}
                  {migrationReport.supabaseObjectsRetained ? 'YES' : 'NO'}
                </p>
                {migrationReport.failures.length > 0 && (
                  <ul className="mt-2 list-inside list-disc text-swiss-red">
                    {migrationReport.failures.map((f, i) => (
                      <li key={`${f.id}-${i}`}>
                        {f.table}/{f.id}: {f.reason}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      <section className="space-y-4 border border-swiss-black bg-white p-4 sm:p-6">
        <div className="flex items-center gap-2 border-b border-swiss-line pb-3">
          <ShieldCheck className="h-4 w-4 text-swiss-red" />
          <h2 className="font-display text-sm font-bold uppercase tracking-[0.14em]">
            SMTP, Security &amp; Schema Status
          </h2>
        </div>

        <dl className="grid grid-cols-1 gap-4 text-xs sm:grid-cols-2">
          <div className="border border-swiss-line bg-swiss-surface p-4">
            <dt className="flex items-center gap-1.5 font-mono uppercase text-swiss-muted">
              <Database className="h-3.5 w-3.5 text-swiss-red" />
              <span>Transactional SMTP</span>
            </dt>
            <dd className="mt-1.5 font-mono text-swiss-black">
              {smtpStatus?.transactionalSmtpConfigured
                ? `Configured (${smtpStatus.host}:${smtpStatus.port} · ${smtpStatus.senderAddress})`
                : 'Not configured in backend/.env (Supabase Auth handles auth mail if configured in Dashboard)'}
            </dd>
          </div>
          <div className="border border-swiss-line bg-swiss-surface p-4">
            <dt className="font-mono uppercase text-swiss-muted">Security Controls</dt>
            <dd className="mt-1.5 font-mono text-swiss-black">
              Supabase JWT + PostgreSQL RLS + Backend Role RBAC + Private Secret Isolation Active
            </dd>
          </div>
        </dl>
      </section>

      <section className="space-y-4 border border-swiss-black bg-white p-4 sm:p-6">
        <div className="flex flex-col gap-2 border-b border-swiss-line pb-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-sm font-bold uppercase tracking-[0.14em] text-swiss-black">
              Tamil Nadu Demo Dataset Controls (Isolated Sandbox)
            </h2>
            <p className="font-mono text-[11px] text-swiss-muted">
              Manage sample (Demo) records across 11 Tamil Nadu cities without ever affecting real production users or records.
            </p>
          </div>
        </div>

        {demoNotice && <AlertBanner variant="success" message={demoNotice} />}

        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
          <button
            type="button"
            disabled={demoActionBusy || isDemoAdmin}
            onClick={async () => {
              setDemoActionBusy(true);
              setError(null);
              setDemoNotice(null);
              try {
                const msg = await seedDemoDatasetApi();
                setDemoNotice(msg);
              } catch (err) {
                setError(extractApiErrorMessage(err, 'Failed to sync Tamil Nadu demo dataset.'));
              } finally {
                setDemoActionBusy(false);
              }
            }}
            className="min-h-[42px] w-full border border-swiss-black bg-white px-4 py-2 font-display text-xs font-semibold uppercase tracking-[0.12em] text-swiss-black hover:bg-swiss-black hover:text-white disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
          >
            Sync / Seed Tamil Nadu Demo Dataset
          </button>

          <button
            type="button"
            disabled={demoActionBusy || isDemoAdmin}
            onClick={async () => {
              setDemoActionBusy(true);
              setError(null);
              setDemoNotice(null);
              try {
                const res = await removeDemoDatasetApi('TN_SAMPLE_ONLY');
                setDemoNotice(
                  `Removed ${res.removedLostCount} TN demo lost & ${res.removedFoundCount} TN demo found records cleanly (production records untouched).`,
                );
              } catch (err) {
                setError(extractApiErrorMessage(err, 'Failed to remove Tamil Nadu demo sample dataset.'));
              } finally {
                setDemoActionBusy(false);
              }
            }}
            className="min-h-[42px] w-full border border-swiss-red bg-white px-4 py-2 font-display text-xs font-semibold uppercase tracking-[0.12em] text-swiss-red hover:bg-swiss-red hover:text-white disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
          >
            Remove Tamil Nadu Demo Sample Records
          </button>
        </div>
      </section>
    </div>
  );
}
