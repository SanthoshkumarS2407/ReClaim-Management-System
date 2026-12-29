import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  Cpu,
  Database,
  Layers,
  RefreshCw,
  Server,
} from 'lucide-react';
import { API_BASE_URL, fetchBackendHealth, HealthResponse } from '../lib/api';
import { getDashboardPathForRole } from '../context/authContext';
import { useAuth } from '../context/useAuth';

interface ArchitectureModule {
  index: string;
  title: string;
  stack: string;
  summary: string;
  icon: typeof Layers;
}

const ARCHITECTURE_MODULES: ArchitectureModule[] = [
  {
    index: '01',
    title: 'Client Interface',
    stack: 'React 19 · TypeScript · Vite 6 · Tailwind CSS 3',
    summary:
      'Swiss-grid responsive SPA foundation configured with React Router, Axios, Lucide icons, Framer Motion, and Recharts.',
    icon: Layers,
  },
  {
    index: '02',
    title: 'Core API & Real-Time Gateway',
    stack: 'Node.js · Express 5 · TypeScript · Socket.IO',
    summary:
      'REST API shell secured with Helmet and CORS, wired for JWT auth, Multer uploads, QRCode generation, and Nodemailer.',
    icon: Server,
  },
  {
    index: '03',
    title: 'Persistence Layer',
    stack: 'Supabase · PostgreSQL',
    summary:
      'Supabase PostgreSQL connection lifecycle and readiness reporting ready for item, claim, and user tables.',
    icon: Database,
  },
  {
    index: '04',
    title: 'Optional AI Microservice',
    stack: 'Python · FastAPI · Uvicorn',
    summary:
      'Decoupled FastAPI service scaffold prepared for future semantic matching and image classification.',
    icon: Cpu,
  },
];

export function HomePage() {
  const { profile, isAuthenticated } = useAuth();
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const checkHealth = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await fetchBackendHealth();
      setHealth(result.data);
      setLatencyMs(result.latencyMs);
    } catch (err) {
      setHealth(null);
      setLatencyMs(null);
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to reach backend health endpoint.',
      );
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
          setLatencyMs(result.latencyMs);
          setError(null);
        }
      } catch (err) {
        if (active) {
          setHealth(null);
          setLatencyMs(null);
          setError(
            err instanceof Error
              ? err.message
              : 'Unable to reach backend health endpoint.',
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    void initialProbe();
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="min-w-0 space-y-10 sm:space-y-12">
      <section className="grid grid-cols-1 gap-6 border-b border-swiss-black pb-8 sm:gap-8 sm:pb-10 lg:grid-cols-12 lg:gap-10">
        <div className="min-w-0 space-y-5 sm:space-y-6 lg:col-span-8">
          <div className="inline-flex max-w-full items-center gap-2 border border-swiss-black px-3 py-1">
            <span className="h-2 w-2 shrink-0 bg-swiss-red" aria-hidden="true" />
            <span className="truncate font-mono text-[10px] font-medium uppercase tracking-[0.14em] sm:text-[11px] sm:tracking-[0.16em]">
              System Foundation / Workspace Ready
            </span>
          </div>

          <div className="flex items-center gap-3.5 sm:gap-5">
            <img
              src="/images/reclaim-logo.jpg"
              alt="ReClaim project logo"
              className="h-14 w-14 shrink-0 object-contain sm:h-20 sm:w-20"
            />
            <h1 className="font-display text-3xl font-bold leading-[1.04] tracking-tight text-swiss-black sm:text-5xl lg:text-6xl">
              ReClaim
              <span className="block text-swiss-red">Management System</span>
            </h1>
          </div>

          <p className="max-w-2xl text-sm leading-relaxed text-swiss-muted sm:text-lg">
            Clean full-stack monorepo scaffold uniting a Swiss-style React 19 interface,
            an Express &amp; Socket.IO TypeScript API on port 5000, Supabase PostgreSQL integration,
            and an optional FastAPI AI service.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-2 sm:gap-4">
            {isAuthenticated && profile ? (
              <Link
                to={getDashboardPathForRole(profile.role)}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 bg-swiss-red px-5 py-3 font-display text-xs font-semibold uppercase tracking-[0.14em] text-white transition-colors hover:bg-swiss-red-dark sm:w-auto"
              >
                <span>Open {profile.role} Dashboard</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 bg-swiss-red px-5 py-3 font-display text-xs font-semibold uppercase tracking-[0.14em] text-white transition-colors hover:bg-swiss-red-dark sm:flex-initial"
                >
                  <span>Sign In</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  to="/signup"
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 border border-swiss-black bg-white px-5 py-3 font-display text-xs font-semibold uppercase tracking-[0.14em] text-swiss-black transition-colors hover:bg-swiss-surface sm:flex-initial"
                >
                  <span>Create Account</span>
                </Link>
              </>
            )}

            <button
              type="button"
              onClick={() => void checkHealth()}
              disabled={loading}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 border border-swiss-black bg-white px-5 py-3 font-display text-xs font-semibold uppercase tracking-[0.14em] text-swiss-black transition-colors hover:bg-swiss-surface disabled:opacity-60 sm:w-auto"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              <span>Ping /api/health</span>
            </button>
          </div>
        </div>

        <aside className="flex min-w-0 flex-col justify-between border border-swiss-black bg-swiss-surface p-4 sm:p-6 lg:col-span-4">
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-swiss-line pb-3">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-swiss-red" />
                <span className="font-display text-xs font-bold uppercase tracking-[0.14em]">
                  Backend Probe
                </span>
              </div>
              <span
                className={`font-mono text-[11px] font-semibold uppercase ${
                  health ? 'text-swiss-black' : 'text-swiss-red'
                }`}
              >
                {loading ? 'CHECKING' : health ? 'ONLINE' : 'OFFLINE'}
              </span>
            </div>

            <dl className="space-y-3 text-sm">
              <div className="flex items-baseline justify-between gap-4">
                <dt className="font-mono text-xs uppercase text-swiss-muted">Endpoint</dt>
                <dd className="truncate font-mono text-xs text-swiss-black">
                  {API_BASE_URL}/health
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-4">
                <dt className="font-mono text-xs uppercase text-swiss-muted">Database</dt>
                <dd className="font-mono text-xs uppercase text-swiss-black">
                  {health ? health.database.status : 'Unavailable'}
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-4">
                <dt className="font-mono text-xs uppercase text-swiss-muted">Latency</dt>
                <dd className="font-mono text-xs text-swiss-black">
                  {latencyMs !== null ? `${latencyMs} ms` : '—'}
                </dd>
              </div>
            </dl>
          </div>

          {error && (
            <p className="mt-4 border-t border-swiss-line pt-3 font-mono text-[11px] leading-relaxed text-swiss-red">
              {error}
            </p>
          )}
        </aside>
      </section>

      <section className="space-y-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="font-mono text-xs uppercase tracking-[0.16em] text-swiss-red">
              Architecture Blueprint
            </p>
            <h2 className="font-display text-2xl font-bold tracking-tight text-swiss-black sm:text-3xl">
              Configured Subsystems
            </h2>
          </div>
          <p className="font-mono text-xs text-swiss-muted">
            4 modular layers · zero placeholder business logic
          </p>
        </div>

        <div className="grid grid-cols-1 border-l border-t border-swiss-black md:grid-cols-2">
          {ARCHITECTURE_MODULES.map((module) => {
            const Icon = module.icon;
            return (
              <article
                key={module.index}
                className="flex min-w-0 flex-col justify-between gap-5 border-b border-r border-swiss-black bg-white p-4 sm:gap-6 sm:p-6"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold tracking-[0.14em] text-swiss-red">
                      {module.index}
                    </span>
                    <Icon className="h-4 w-4 text-swiss-black" />
                  </div>
                  <h3 className="font-display text-xl font-bold text-swiss-black">
                    {module.title}
                  </h3>
                  <p className="text-sm leading-relaxed text-swiss-muted">
                    {module.summary}
                  </p>
                </div>
                <p className="border-t border-swiss-line pt-3 font-mono text-[11px] uppercase tracking-wider text-swiss-black">
                  {module.stack}
                </p>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
