import { ApiError } from '../utils/ApiError';

interface SupabaseLikeError {
  message?: string;
  status?: number;
  code?: string;
  name?: string;
}

const isEmailDeliveryFailure = (lowerMessage: string): boolean => {
  return (
    lowerMessage.includes('error sending confirmation email') ||
    lowerMessage.includes('error sending recovery email') ||
    lowerMessage.includes('error sending magic link') ||
    lowerMessage.includes('error sending invite') ||
    lowerMessage.includes('error sending email') ||
    lowerMessage.includes('confirmation email') ||
    lowerMessage.includes('smtp')
  );
};

const isNetworkFailure = (message: string, err?: SupabaseLikeError): boolean => {
  if (err?.status === 0) {
    return true;
  }
  const lower = message.toLowerCase();
  if (err?.name === 'AuthRetryableFetchError') {
    // @supabase/auth-js wraps HTTP 500..504 JSON errors (like SMTP failures) in
    // AuthRetryableFetchError; only classify 0, gateway errors, or transport messages as network failures.
    if (
      typeof err.status !== 'number' ||
      (err.status >= 502 && err.status <= 599)
    ) {
      return !isEmailDeliveryFailure(lower);
    }
    if (err.status === 500 && isEmailDeliveryFailure(lower)) {
      return false;
    }
  }
  return (
    lower.includes('fetch failed') ||
    lower.includes('timeout') ||
    lower.includes('timed out') ||
    lower.includes('aborted') ||
    lower.includes('network') ||
    lower.includes('socket hang up') ||
    lower.includes('econnreset') ||
    lower.includes('epipe') ||
    lower.includes('econnrefused') ||
    lower.includes('enotfound')
  );
};

export const mapSupabaseAuthError = (error: unknown): ApiError => {
  if (error instanceof ApiError) {
    return error;
  }

  const err = (typeof error === 'object' && error !== null ? error : {}) as SupabaseLikeError;
  const message = typeof err.message === 'string' && err.message.trim() ? err.message.trim() : 'Authentication failed.';
  const lower = message.toLowerCase();

  if (isEmailDeliveryFailure(lower)) {
    return new ApiError(
      502,
      'Verification email could not be sent by Supabase Auth SMTP. Verify Supabase Auth SMTP settings and Resend domain/recipient permissions (onboarding@resend.dev only delivers to your own Resend account email).',
      'EMAIL_DELIVERY_FAILED',
    );
  }

  if (isNetworkFailure(message, err)) {
    return new ApiError(503, 'Authentication service is temporarily unreachable. Please try again.', 'AUTH_NETWORK_ERROR');
  }

  if (err.status === 500 || err.name === 'AuthRetryableFetchError') {
    return new ApiError(
      502,
      `Authentication server error: ${message}`,
      err.code || 'AUTH_SERVER_ERROR',
    );
  }

  if (lower.includes('invalid login credentials') || lower.includes('invalid credentials')) {
    return new ApiError(401, 'Invalid email or password.', 'INVALID_CREDENTIALS');
  }

  if (lower.includes('email not confirmed')) {
    return new ApiError(
      403,
      'Please verify your email address from your inbox before signing in.',
      'EMAIL_NOT_CONFIRMED',
    );
  }

  if (
    lower.includes('already registered') ||
    lower.includes('already been registered') ||
    lower.includes('user already exists') ||
    err.code === 'user_already_exists' ||
    err.code === 'email_exists'
  ) {
    return new ApiError(409, 'An account with this email already exists.', 'EMAIL_ALREADY_EXISTS');
  }

  if (
    lower.includes('jwt expired') ||
    lower.includes('token is expired') ||
    lower.includes('invalid jwt') ||
    lower.includes('session from session_id') ||
    lower.includes('session not found') ||
    lower.includes('refresh token') ||
    err.status === 401
  ) {
    return new ApiError(401, 'Session is invalid or has expired. Please sign in again.', 'SESSION_EXPIRED');
  }

  if (
    err.code === 'over_email_send_rate_limit' ||
    lower.includes('email rate limit')
  ) {
    return new ApiError(
      429,
      'Supabase email delivery rate limit exceeded. Wait before trying again, or configure custom SMTP / disable email confirmation in Supabase Auth settings for development.',
      'EMAIL_RATE_LIMITED',
    );
  }

  if (err.status === 429 || lower.includes('rate limit')) {
    return new ApiError(429, 'Too many authentication requests. Please wait a moment and try again.', 'RATE_LIMITED');
  }

  const statusCode = typeof err.status === 'number' && err.status >= 400 && err.status < 600 ? err.status : 400;
  return new ApiError(statusCode, message, err.code);
};

export const mapPostgresError = (error: unknown, fallbackMessage = 'Database operation failed.'): ApiError => {
  if (error instanceof ApiError) {
    return error;
  }

  const err = (typeof error === 'object' && error !== null ? error : {}) as SupabaseLikeError;
  const message = typeof err.message === 'string' && err.message.trim() ? err.message.trim() : fallbackMessage;

  if (isNetworkFailure(message, err)) {
    return new ApiError(503, 'Database service is temporarily unreachable. Please try again.', 'DB_NETWORK_ERROR');
  }

  if (err.code === '42501' || message.toLowerCase().includes('permission denied')) {
    return new ApiError(
      503,
      'Database table permissions are not yet granted for the backend role. Apply the SQL grant migration in Supabase and retry.',
      'DB_PERMISSION_DENIED',
    );
  }

  if (err.code === '23505') {
    return new ApiError(409, 'A record with this unique value already exists.', 'DUPLICATE_RECORD');
  }

  return new ApiError(500, message, err.code);
};
