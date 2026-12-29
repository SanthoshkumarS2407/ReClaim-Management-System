import { FormEvent, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Loader2 } from 'lucide-react';
import { AuthShell } from '../../components/auth/AuthShell';
import { AlertBanner } from '../../components/ui/AlertBanner';
import { PasswordInput } from '../../components/ui/PasswordInput';
import { apiClient, extractApiErrorMessage } from '../../lib/api';
import { validatePasswordStrength } from '../../lib/validation';
import { ApiSuccessResponse } from '../../types/auth';

interface ParsedRecoveryParams {
  accessToken: string | null;
  tokenHash: string | null;
  linkError: string | null;
}

const parseRecoveryParams = (hash: string, search: string): ParsedRecoveryParams => {
  const hashParams = new URLSearchParams(hash.startsWith('#') ? hash.slice(1) : hash);
  const queryParams = new URLSearchParams(search);

  const errorDescription =
    hashParams.get('error_description') ||
    queryParams.get('error_description') ||
    hashParams.get('error') ||
    queryParams.get('error');

  const accessToken =
    hashParams.get('access_token') || queryParams.get('access_token');
  const tokenHash =
    queryParams.get('token_hash') || hashParams.get('token_hash');

  return {
    accessToken,
    tokenHash,
    linkError: errorDescription ? errorDescription.replace(/\+/g, ' ') : null,
  };
};

export function ResetPasswordPage() {
  const location = useLocation();
  const navigate = useNavigate();

  const recovery = useMemo(
    () => parseRecoveryParams(location.hash, location.search),
    [location.hash, location.search],
  );

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string | null>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submitLockRef = useRef(false);

  const hasValidToken = Boolean(recovery.accessToken || recovery.tokenHash);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitLockRef.current) {
      return;
    }

    setFormError(null);

    const passwordErr = validatePasswordStrength(newPassword);
    const confirmErr =
      confirmPassword !== newPassword ? 'Passwords do not match.' : null;

    if (passwordErr || confirmErr) {
      setFieldErrors({ newPassword: passwordErr, confirmPassword: confirmErr });
      return;
    }

    setFieldErrors({});
    submitLockRef.current = true;
    setSubmitting(true);

    try {
      await apiClient.post<ApiSuccessResponse<null>>('/auth/reset-password', {
        accessToken: recovery.accessToken,
        tokenHash: recovery.tokenHash,
        newPassword,
      });

      navigate('/login', {
        replace: true,
        state: { passwordResetSuccess: true },
      });
    } catch (error) {
      setFormError(
        extractApiErrorMessage(error, 'Unable to reset your password.'),
      );
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      index="04"
      eyebrow="Credentials Update"
      title="Set a new password"
      subtitle="Choose a strong new password for your ReClaim account."
      asideTitle="Password Requirements"
      asidePoints={[
        'Minimum 8 characters with uppercase, lowercase, and numeric characters.',
        'Recovery token is verified server-side before updating credentials.',
        'You will be redirected to sign in with your new password.',
      ]}
    >
      {recovery.linkError || !hasValidToken ? (
        <div className="space-y-5">
          <AlertBanner
            variant="error"
            message={
              recovery.linkError ||
              'Missing or expired password recovery token. Please request a new password reset link.'
            }
          />
          <div className="flex flex-wrap gap-3">
            <Link
              to="/forgot-password"
              className="inline-flex items-center gap-2 bg-swiss-red px-5 py-2.5 font-display text-xs font-semibold uppercase tracking-[0.14em] text-white hover:bg-swiss-red-dark"
            >
              <span>Request New Reset Link</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              to="/login"
              className="inline-flex items-center gap-2 border border-swiss-black px-5 py-2.5 font-display text-xs font-semibold uppercase tracking-[0.14em] text-swiss-black hover:bg-swiss-surface"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Back to Sign In</span>
            </Link>
          </div>
        </div>
      ) : (
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5" noValidate>
          {formError && <AlertBanner variant="error" message={formError} />}

          <PasswordInput
            id="reset-password"
            label="New Password"
            autoComplete="new-password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="Enter new password"
            hint="At least 8 characters with uppercase, lowercase, and a number."
            error={fieldErrors.newPassword}
          />

          <PasswordInput
            id="reset-confirm-password"
            label="Confirm New Password"
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Re-enter new password"
            error={fieldErrors.confirmPassword}
          />

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 bg-swiss-red px-5 py-3 font-display text-xs font-semibold uppercase tracking-[0.16em] text-white transition-colors hover:bg-swiss-red-dark disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Updating Password...</span>
              </>
            ) : (
              <>
                <span>Update Password</span>
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>
        </form>
      )}
    </AuthShell>
  );
}
