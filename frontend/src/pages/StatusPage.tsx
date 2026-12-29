import { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertCircle, CheckCircle2, RefreshCw } from 'lucide-react';
import {
  API_BASE_URL,
  fetchBackendHealth,
  HealthResponse,
  SOCKET_URL,
} from '../lib/api';

interface LatencySample {
  sample: string;
  latencyMs: number;
  ok: boolean;
}

export function StatusPage() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [samples, setSamples] = useState<LatencySample[]>([]);

  const runProbe = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await fetchBackendHealth();
      setHealth(result.data);
      setSamples((prev) => [
        ...prev.slice(-7),
        {
          sample: `#${prev.length + 1}`,
          latencyMs: result.latencyMs,
          ok: true,
        },
      ]);
    } catch (err) {
      setHealth(null);
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to reach backend health endpoint.',
      );
      setSamples((prev) => [
        ...prev.slice(-7),
        {
          sample: `#${prev.length + 1}`,
          latencyMs: 0,
          ok: false,
        },
      ]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const initialProbe = async () => {
      try {
        const result = await fetchBackendHealth();
        if (active) {
          setHealth(result.data);
          setError(null);
          setSamples((prev) => [
            ...prev.slice(-7),
            {
              sample: `#${prev.length + 1}`,
              latencyMs: result.latencyMs,
              ok: true,
            },
          ]);
        }
      } catch (err) {
        if (active) {
          setHealth(null);
          setError(
            err instanceof Error
              ? err.message
              : 'Failed to reach backend health endpoint.',
          );
          setSamples((prev) => [
            ...prev.slice(-7),
            {
              sample: `#${prev.length + 1}`,
              latencyMs: 0,
              ok: false,
            },
          ]);
        }
      }
    };

    void initialProbe();
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="min-w-0 space-y-8 sm:space-y-10">
      <div className="flex flex-col gap-4 border-b border-swiss-black pb-5 sm:flex-row sm:items-end sm:justify-between sm:pb-6">
        <div className="min-w-0 space-y-2">
          <p className="font-mono text-xs uppercase tracking-[0.16em] text-swiss-red">
            Diagnostics / Live Probe
          </p>
          <h1 className="font-display text-2xl font-bold tracking-tight text-swiss-black sm:text-3xl lg:text-4xl">
            System Health &amp; Telemetry
          </h1>
        </div>

        <button
          type="button"
          onClick={() => void runProbe()}
          disabled={loading}
          className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-2 border border-swiss-black bg-swiss-black px-5 py-2.5 font-display text-xs font-semibold uppercase tracking-[0.14em] text-white transition-colors hover:bg-swiss-red disabled:opacity-60 sm:w-auto"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          <span>Run Health Check</span>
        </button>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="min-w-0 space-y-4 border border-swiss-black bg-white p-4 sm:p-6 lg:col-span-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-swiss-line pb-3">
            <h2 className="font-display text-sm font-bold uppercase tracking-[0.14em]">
              API Health Response
            </h2>
            {health ? (
              <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-swiss-black">
                <CheckCircle2 className="h-4 w-4 text-swiss-red" />
                HTTP 200
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-swiss-red">
                <AlertCircle className="h-4 w-4" />
                {loading ? 'PROBING' : 'UNREACHABLE'}
              </span>
            )}
          </div>

          <dl className="divide-y divide-swiss-line text-sm">
            <div className="flex flex-col gap-1 py-2.5 sm:flex-row sm:justify-between sm:gap-4">
              <dt className="shrink-0 font-mono text-xs uppercase text-swiss-muted">API Base URL</dt>
              <dd className="min-w-0 break-all font-mono text-xs text-swiss-black sm:text-right">{API_BASE_URL}</dd>
            </div>
            <div className="flex flex-col gap-1 py-2.5 sm:flex-row sm:justify-between sm:gap-4">
              <dt className="shrink-0 font-mono text-xs uppercase text-swiss-muted">Socket URL</dt>
              <dd className="min-w-0 break-all font-mono text-xs text-swiss-black sm:text-right">{SOCKET_URL}</dd>
            </div>
            <div className="flex justify-between gap-4 py-2.5">
              <dt className="font-mono text-xs uppercase text-swiss-muted">Service</dt>
              <dd className="min-w-0 truncate font-mono text-xs text-swiss-black">
                {health?.service ?? '—'}
              </dd>
            </div>
            <div className="flex justify-between gap-4 py-2.5">
              <dt className="font-mono text-xs uppercase text-swiss-muted">Environment</dt>
              <dd className="font-mono text-xs uppercase text-swiss-black">
                {health?.environment ?? '—'}
              </dd>
            </div>
            <div className="flex justify-between gap-4 py-2.5">
              <dt className="font-mono text-xs uppercase text-swiss-muted">Backend Port</dt>
              <dd className="font-mono text-xs text-swiss-black">
                {health?.port ?? '5000'}
              </dd>
            </div>
            <div className="flex justify-between gap-4 py-2.5">
              <dt className="font-mono text-xs uppercase text-swiss-muted">Database</dt>
              <dd className="font-mono text-xs uppercase text-swiss-black">
                {health?.database.status ?? 'unavailable'}
              </dd>
            </div>
            <div className="flex justify-between gap-4 py-2.5">
              <dt className="font-mono text-xs uppercase text-swiss-muted">Uptime</dt>
              <dd className="font-mono text-xs text-swiss-black">
                {health ? `${health.uptimeSeconds}s` : '—'}
              </dd>
            </div>
          </dl>

          {error && (
            <div className="border border-swiss-red bg-swiss-surface p-3 font-mono text-xs text-swiss-red">
              {error}
            </div>
          )}
        </section>

        <section className="flex min-w-0 flex-col justify-between border border-swiss-black bg-white p-4 sm:p-6 lg:col-span-7">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-swiss-line pb-3">
            <div>
              <h2 className="font-display text-sm font-bold uppercase tracking-[0.14em]">
                Measured Probe Latency (ms)
              </h2>
              <p className="mt-1 font-mono text-[11px] text-swiss-muted">
                Recorded live from GET /api/health checks in this session
              </p>
            </div>
            <span className="font-mono text-xs text-swiss-black">
              {samples.length} {samples.length === 1 ? 'sample' : 'samples'}
            </span>
          </div>

          <div className="h-60 w-full min-w-0 sm:h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={samples} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid stroke="#E5E5E5" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="sample"
                  tick={{ fill: '#525252', fontSize: 11, fontFamily: 'monospace' }}
                  axisLine={{ stroke: '#0A0A0A' }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: '#525252', fontSize: 11, fontFamily: 'monospace' }}
                  axisLine={{ stroke: '#0A0A0A' }}
                  tickLine={false}
                  unit="ms"
                />
                <Tooltip
                  cursor={{ fill: '#FAFAFA' }}
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    border: '1px solid #0A0A0A',
                    borderRadius: 0,
                    fontSize: '12px',
                    fontFamily: 'monospace',
                  }}
                />
                <Bar dataKey="latencyMs" name="Latency (ms)" fill="#EE3A24" maxBarSize={40} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>
    </div>
  );
}
