import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';
import { ApiErrorResponse, ApiSuccessResponse, AuthResult } from '../types/auth';
import { clearStoredSession, getStoredSession, setStoredSession } from './authStorage';

export interface HealthResponse {
  success: boolean;
  status: string;
  service: string;
  environment: string;
  port: number;
  uptimeSeconds: number;
  timestamp: string;
  database: {
    provider?: string;
    status: 'disconnected' | 'connected' | 'connecting' | 'disconnecting' | 'error' | string;
    latencyMs?: number;
    error?: string;
  };
}

export interface HealthCheckResult {
  data: HealthResponse;
  latencyMs: number;
}

export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL?.trim() ||
  (import.meta.env.DEV ? '/api' : 'http://localhost:5000/api');

export const SOCKET_URL =
  import.meta.env.VITE_SOCKET_URL?.trim() ||
  (import.meta.env.DEV && typeof window !== 'undefined'
    ? window.location.origin
    : 'http://localhost:5000');

export const APP_NAME =
  import.meta.env.VITE_APP_NAME?.trim() || 'ReClaim';

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
  },
});

type RetryableRequestConfig = InternalAxiosRequestConfig & { _retry?: boolean };

let sessionInvalidatedHandler: (() => void) | null = null;
let refreshPromise: Promise<string | null> | null = null;

export const registerSessionInvalidatedHandler = (handler: (() => void) | null): void => {
  sessionInvalidatedHandler = handler;
};

const REFRESH_EXCLUDED_PATHS = [
  '/auth/login',
  '/auth/demo-login',
  '/auth/signup',
  '/auth/refresh',
  '/auth/forgot-password',
  '/auth/reset-password',
  '/health',
];

const refreshAccessToken = async (): Promise<string | null> => {
  const stored = getStoredSession();
  if (!stored?.refreshToken) {
    return null;
  }

  try {
    const response = await axios.post<ApiSuccessResponse<AuthResult>>(
      `${API_BASE_URL}/auth/refresh`,
      { refreshToken: stored.refreshToken },
      { timeout: 15000 },
    );

    const nextSession = response.data.data.session;
    if (!nextSession) {
      clearStoredSession();
      sessionInvalidatedHandler?.();
      return null;
    }

    setStoredSession(nextSession);
    return nextSession.accessToken;
  } catch {
    clearStoredSession();
    sessionInvalidatedHandler?.();
    return null;
  }
};

apiClient.interceptors.request.use((config) => {
  const session = getStoredSession();
  if (session?.accessToken && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${session.accessToken}`;
  }
  if (config.data instanceof FormData) {
    delete config.headers['Content-Type'];
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError<ApiErrorResponse>) => {
    const originalRequest = error.config as RetryableRequestConfig | undefined;
    const status = error.response?.status;
    const url = originalRequest?.url ?? '';

    const shouldSkipRefresh = REFRESH_EXCLUDED_PATHS.some((path) => url.includes(path));

    if (status === 401 && originalRequest && !originalRequest._retry && !shouldSkipRefresh) {
      originalRequest._retry = true;

      if (!refreshPromise) {
        refreshPromise = refreshAccessToken().finally(() => {
          refreshPromise = null;
        });
      }

      const newToken = await refreshPromise;
      if (newToken) {
        originalRequest.headers.Authorization = `Bearer ${newToken}`;
        return apiClient(originalRequest);
      }
    }

    return Promise.reject(error);
  },
);

export const extractApiErrorMessage = (
  error: unknown,
  fallback = 'An unexpected error occurred. Please try again.',
): string => {
  if (axios.isAxiosError<ApiErrorResponse>(error)) {
    const apiMsg = error.response?.data?.message;
    if (typeof apiMsg === 'string' && apiMsg.trim()) {
      return apiMsg;
    }
    if (error.code === 'ECONNABORTED' || error.message.toLowerCase().includes('timeout')) {
      return 'Request timed out. Please check your connection and try again.';
    }
    if (!error.response) {
      return 'Unable to reach the backend server. Please confirm the API is running.';
    }
  }
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }
  return fallback;
};

export const fetchBackendHealth = async (): Promise<HealthCheckResult> => {
  const startedAt = performance.now();
  const response = await apiClient.get<HealthResponse>('/health');
  const latencyMs = Math.max(1, Math.round(performance.now() - startedAt));

  return {
    data: response.data,
    latencyMs,
  };
};
