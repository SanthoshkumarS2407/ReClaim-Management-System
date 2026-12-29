import dns from 'dns';
import http from 'http';
import https from 'https';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { env, validateSupabaseEnv } from './env';
import { logger } from '../utils/logger';

dns.setDefaultResultOrder('ipv4first');

export type DatabaseStatus = 'disconnected' | 'connected' | 'error';

export interface DatabaseHealth {
  provider: 'supabase-postgresql';
  status: DatabaseStatus;
  latencyMs?: number;
  error?: string;
}

const SUPABASE_CONNECT_TIMEOUT_MS = 15000;
const SUPABASE_BASE_TIMEOUT_MS = 15000;
const LARGE_BODY_THRESHOLD_BYTES = 64 * 1024;
const CONSERVATIVE_UPLOAD_BYTES_PER_SEC = 24 * 1024;
const MAX_UPLOAD_TIMEOUT_MS = 240000;
const NULL_BODY_STATUSES = new Set([101, 204, 205, 304]);

const computeRequestDeadlineMs = (bodyLength: number): number => {
  if (bodyLength <= LARGE_BODY_THRESHOLD_BYTES) {
    return SUPABASE_BASE_TIMEOUT_MS;
  }
  const transferBudgetMs = Math.ceil(
    (bodyLength / CONSERVATIVE_UPLOAD_BYTES_PER_SEC) * 1000,
  );
  return Math.min(
    MAX_UPLOAD_TIMEOUT_MS,
    SUPABASE_BASE_TIMEOUT_MS + transferBudgetMs,
  );
};

const ipv4HttpsAgent = new https.Agent({
  keepAlive: true,
  family: 4,
  maxSockets: 25,
});

const ipv4HttpAgent = new http.Agent({
  keepAlive: true,
  family: 4,
  maxSockets: 25,
});

// Use Node's ipv4-pinned http/https transport so dual-stack NAT64 IPv6 records
// do not cause undici ConnectTimeoutError stalls against Supabase endpoints.
// Separate connect/TLS timeout (15s) from body-size-aware transfer deadline so
// large Storage uploads draining over TCP are not prematurely killed mid-flight.
const fetchWithIpv4Timeout: typeof fetch = async (input, init) => {
  const webReq = input instanceof Request ? input : new Request(input, init);
  const targetUrl = new URL(webReq.url);
  const isHttps = targetUrl.protocol === 'https:';
  const transport = isHttps ? https : http;
  const agent = isHttps ? ipv4HttpsAgent : ipv4HttpAgent;

  const hasBody =
    webReq.method !== 'GET' && webReq.method !== 'HEAD' && webReq.body !== null;
  const bodyBuffer = hasBody ? Buffer.from(await webReq.arrayBuffer()) : null;

  const headers: Record<string, string> = {};
  webReq.headers.forEach((value, key) => {
    headers[key] = value;
  });
  if (bodyBuffer && !headers['content-length']) {
    headers['content-length'] = String(bodyBuffer.byteLength);
  }

  const signal = init?.signal ?? webReq.signal;
  const requestDeadlineMs = computeRequestDeadlineMs(bodyBuffer?.byteLength ?? 0);

  const executeAttempt = (allowKeepAlive: boolean): Promise<Response> =>
    new Promise<Response>((resolve, reject) => {
      if (signal?.aborted) {
        reject(new DOMException('The operation was aborted.', 'AbortError'));
        return;
      }

      let settled = false;
      let responseStarted = false;
      let connectTimer: NodeJS.Timeout | null = null;
      let deadlineTimer: NodeJS.Timeout | null = null;

      const req = transport.request(
        {
          protocol: targetUrl.protocol,
          hostname: targetUrl.hostname,
          port: targetUrl.port || (isHttps ? 443 : 80),
          path: `${targetUrl.pathname}${targetUrl.search}`,
          method: webReq.method,
          headers: allowKeepAlive
            ? headers
            : { ...headers, connection: 'close' },
          agent: allowKeepAlive ? agent : undefined,
          family: 4,
        },
        (res) => {
          responseStarted = true;
          clearConnectTimer();
          const chunks: Buffer[] = [];
          res.on('data', (chunk: Buffer) => chunks.push(chunk));
          res.on('end', () => {
            cleanup();
            if (settled) return;
            settled = true;
            const status = res.statusCode ?? 500;
            const responseHeaders = new Headers();
            for (const [key, val] of Object.entries(res.headers)) {
              if (Array.isArray(val)) {
                for (const item of val) responseHeaders.append(key, item);
              } else if (typeof val === 'string') {
                responseHeaders.set(key, val);
              }
            }

            const rawBody = NULL_BODY_STATUSES.has(status)
              ? null
              : Buffer.concat(chunks);
            resolve(
              new Response(rawBody, {
                status,
                statusText: res.statusMessage ?? '',
                headers: responseHeaders,
              }),
            );
          });
          res.on('error', (err) => {
            cleanup();
            if (!settled) {
              settled = true;
              reject(err);
            }
          });
        },
      );

      const clearConnectTimer = () => {
        if (connectTimer) {
          clearTimeout(connectTimer);
          connectTimer = null;
        }
      };

      const onAbort = () => {
        cleanup();
        if (!settled) {
          settled = true;
          const reason =
            signal?.reason instanceof Error
              ? signal.reason
              : new DOMException('The operation was aborted.', 'AbortError');
          req.destroy(reason);
          reject(reason);
        }
      };

      const cleanup = () => {
        clearConnectTimer();
        if (deadlineTimer) {
          clearTimeout(deadlineTimer);
          deadlineTimer = null;
        }
        signal?.removeEventListener('abort', onAbort);
      };

      signal?.addEventListener('abort', onAbort, { once: true });

      connectTimer = setTimeout(() => {
        cleanup();
        if (!settled) {
          settled = true;
          const timeoutErr = new DOMException('The operation timed out.', 'TimeoutError');
          req.destroy(timeoutErr);
          reject(timeoutErr);
        }
      }, SUPABASE_CONNECT_TIMEOUT_MS);

      deadlineTimer = setTimeout(() => {
        cleanup();
        if (!settled) {
          settled = true;
          const timeoutErr = new DOMException('The operation timed out.', 'TimeoutError');
          req.destroy(timeoutErr);
          reject(timeoutErr);
        }
      }, requestDeadlineMs);

      req.on('socket', (socket) => {
        if (!socket.connecting) {
          clearConnectTimer();
          return;
        }
        const handshakeEvent = isHttps ? 'secureConnect' : 'connect';
        socket.once(handshakeEvent, clearConnectTimer);
      });

      req.on('error', (err: NodeJS.ErrnoException) => {
        cleanup();
        if (settled) {
          return;
        }
        const isTransientSocket =
          !responseStarted &&
          (err.code === 'ECONNRESET' || err.code === 'EPIPE') &&
          allowKeepAlive &&
          !signal?.aborted;
        if (isTransientSocket) {
          settled = true;
          executeAttempt(false).then(resolve, reject);
          return;
        }
        settled = true;
        reject(err);
      });

      if (bodyBuffer) {
        req.write(bodyBuffer);
      }
      req.end();
    });

  return executeAttempt(true);
};

const formatSupabaseError = (error: unknown): string => {
  if (!error) return 'Unknown Supabase error';
  if (typeof error === 'string') return error;

  if (typeof error === 'object') {
    const errObj = error as {
      message?: unknown;
      name?: unknown;
      status?: unknown;
      cause?: unknown;
    };
    const baseMessage =
      typeof errObj.message === 'string' && errObj.message.trim() && errObj.message !== '{}'
        ? errObj.message.trim()
        : typeof errObj.name === 'string' && errObj.name.trim()
          ? errObj.name.trim()
          : 'Supabase request failed';

    const cause = errObj.cause as { code?: unknown; message?: unknown } | undefined;
    const causeDetail =
      cause && typeof cause === 'object'
        ? [cause.code, cause.message].filter((v) => typeof v === 'string' && v.trim()).join(': ')
        : '';

    if (causeDetail && !baseMessage.includes(causeDetail)) {
      return `${baseMessage} (${causeDetail})`;
    }
    return baseMessage;
  }

  return String(error);
};

export const supabase: SupabaseClient | null =
  env.supabaseUrl && env.supabaseSecretKey
    ? createClient(env.supabaseUrl, env.supabaseSecretKey, {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
        global: {
          fetch: fetchWithIpv4Timeout,
        },
      })
    : null;

export const getSupabaseClient = (): SupabaseClient => {
  if (!supabase) {
    throw new Error(
      'Supabase client is not initialized. Check SUPABASE_URL and SUPABASE_SECRET_KEY.',
    );
  }
  return supabase;
};

export const createSupabaseAuthClient = (): SupabaseClient => {
  if (!env.supabaseUrl || !env.supabasePublishableKey) {
    throw new Error(
      'Supabase auth client is not initialized. Check SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY.',
    );
  }

  return createClient(env.supabaseUrl, env.supabasePublishableKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
    global: {
      fetch: fetchWithIpv4Timeout,
    },
  });
};

export const checkDatabaseConnection = async (): Promise<DatabaseHealth> => {
  const { isSupabaseConfigured, missingSupabaseVars } = validateSupabaseEnv();

  if (!isSupabaseConfigured || !supabase) {
    return {
      provider: 'supabase-postgresql',
      status: 'disconnected',
      error: `Missing environment variables: ${missingSupabaseVars.join(', ')}`,
    };
  }

  const startedAt = performance.now();
  try {
    // Verifies both project reachability and secret-key authorization against Postgres-backed Auth Admin.
    const { error } = await supabase.auth.admin.listUsers({ page: 1, perPage: 1 });
    const latencyMs = Math.max(1, Math.round(performance.now() - startedAt));

    if (error) {
      return {
        provider: 'supabase-postgresql',
        status: 'error',
        latencyMs,
        error: formatSupabaseError(error),
      };
    }

    return {
      provider: 'supabase-postgresql',
      status: 'connected',
      latencyMs,
    };
  } catch (error) {
    const latencyMs = Math.max(1, Math.round(performance.now() - startedAt));
    return {
      provider: 'supabase-postgresql',
      status: 'error',
      latencyMs,
      error: formatSupabaseError(error),
    };
  }
};

export const connectDatabase = async (): Promise<DatabaseHealth> => {
  const health = await checkDatabaseConnection();

  if (health.status === 'connected') {
    logger.info(`Connected to Supabase PostgreSQL (${health.latencyMs}ms).`);
    return health;
  }

  if (health.status === 'disconnected') {
    logger.warn(health.error ?? 'Supabase is not configured; skipping database check.');
    return health;
  }

  logger.error(`Supabase connection check failed: ${health.error ?? 'Unknown error'}`);
  if (env.nodeEnv === 'production') {
    throw new Error(health.error ?? 'Supabase connection failed.');
  }

  return health;
};
