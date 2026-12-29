import { FormEvent, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Loader2 } from 'lucide-react';
import { AuthShell } from '../../components/auth/AuthShell';
import { AlertBanner } from '../../components/ui/AlertBanner';
import { apiClient, extractApiErrorMessage } from '../../lib/api';
import { validateEmailField } from '../../lib/validation';
import { ApiSuccessResponse } from '../../types/auth';

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submitLockRef = useRef(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitLockRef.current) {
      return;
    }

    setFormError(null);
    setSuccessMessage(null);

    const emailErr = validateEmailField(email);
    if (emailErr) {
      setFieldError(emailErr);
      return;
    }

    setFieldError(null);
    submitLockRef.current = true;
    setSubmitting(true);

    try {
      const response = await apiClient.post<ApiSuccessResponse<null>>(
        '/auth/forgot-password',
        { email: email.trim() },
      );
      setSuccessMessage(
        response.data.message ??
          'If an account exists for that email, a password reset link has been sent.',
      );
    } catch (error) {
      setFormError(
        extractApiErrorMessage(error, 'Unable to send password reset email.'),
      );
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      index="03"
      eyebrow="Recovery"
      title="Reset your password"
      subtitle="Enter your registered email address to receive a secure single-use Supabase password recovery link."
      asideTitle="Recovery Security"
      asidePoints={[
        'Reset links redirect exclusively to your configured /reset-password route.',
        'Responses do not reveal whether an email address is registered.',
        'Recovery tokens expire automatically and are invalidated after reset.',
      ]}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5" noValidate>
        {formError && <AlertBanner variant="error" message={formError} />}
        {successMessage && <AlertBanner variant="success" message={successMessage} />}

        <div className="space-y-1.5">
          <label
            htmlFor="forgot-email"
            className="block font-display text-xs font-semibold uppercase tracking-[0.14em] text-swiss-black"
          >
            Account Email Address
          </label>
          <input
            id="forgot-email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@example.com"
            className={`w-full border bg-white px-3.5 py-2.5 text-sm text-swiss-black placeholder:text-neutral-400 focus:outline-none ${
              fieldError ? 'border-swiss-red' : 'border-swiss-black focus:border-swiss-red'
            }`}
          />
          {fieldError && (
            <p className="font-mono text-[11px] text-swiss-red">{fieldError}</p>
          )}
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 bg-swiss-red px-5 py-3 font-display text-xs font-semibold uppercase tracking-[0.16em] text-white transition-colors hover:bg-swiss-red-dark disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Sending Reset Link...</span>
            </>
          ) : (
            <>
              <span>Send Recovery Email</span>
              <ArrowRight className="h-4 w-4" />
            </>
          )}
        </button>

        <div className="pt-1">
          <Link
            to="/login"
            className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-wider text-swiss-black hover:text-swiss-red"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Sign In</span>
          </Link>
        </div>
      </form>
    </AuthShell>
  );
}
