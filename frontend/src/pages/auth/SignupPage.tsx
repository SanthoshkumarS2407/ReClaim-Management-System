import { FormEvent, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Loader2 } from 'lucide-react';
import { AuthShell } from '../../components/auth/AuthShell';
import { AlertBanner } from '../../components/ui/AlertBanner';
import { PasswordInput } from '../../components/ui/PasswordInput';
import { getDashboardPathForRole } from '../../context/authContext';
import { useAuth } from '../../context/useAuth';
import { extractApiErrorMessage } from '../../lib/api';
import {
  validateEmailField,
  validateFullNameField,
  validateOptionalPhoneField,
  validatePasswordStrength,
} from '../../lib/validation';

export function SignupPage() {
  const { signup } = useAuth();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string | null>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmationMessage, setConfirmationMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submitLockRef = useRef(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitLockRef.current) {
      return;
    }

    setFormError(null);
    setConfirmationMessage(null);

    const errors: Record<string, string | null> = {
      fullName: validateFullNameField(fullName),
      email: validateEmailField(email),
      phone: validateOptionalPhoneField(phone),
      password: validatePasswordStrength(password),
      confirmPassword:
        confirmPassword !== password ? 'Passwords do not match.' : null,
    };

    if (Object.values(errors).some(Boolean)) {
      setFieldErrors(errors);
      return;
    }

    setFieldErrors({});
    submitLockRef.current = true;
    setSubmitting(true);

    try {
      const result = await signup({
        fullName: fullName.trim(),
        email: email.trim(),
        phone: phone.trim() || undefined,
        password,
      });

      if (result.requiresEmailConfirmation || !result.session) {
        setConfirmationMessage(
          `Account created for ${result.profile.email}. Please check your inbox to confirm your email before signing in.`,
        );
        return;
      }

      navigate(getDashboardPathForRole(result.profile.role), { replace: true });
    } catch (error) {
      setFormError(extractApiErrorMessage(error, 'Unable to create account.'));
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      index="02"
      eyebrow="Registration"
      title="Create a user account"
      subtitle="Register to report lost items, submit ownership claims, and track verification updates."
      asideTitle="Account Provisioning Rules"
      asidePoints={[
        'All self-registered accounts are strictly provisioned with the USER role.',
        'Your profile is synchronized immediately with public.profiles.',
        'STAFF and ADMIN privileges are granted solely by an administrator.',
      ]}
    >
      {confirmationMessage ? (
        <div className="space-y-5 border border-swiss-black bg-swiss-surface p-6">
          <div className="flex items-center gap-2 font-display text-sm font-bold uppercase tracking-[0.14em] text-swiss-black">
            <CheckCircle2 className="h-5 w-5 text-swiss-red" />
            <span>Verification Email Sent</span>
          </div>
          <p className="text-sm leading-relaxed text-swiss-ink">
            {confirmationMessage}
          </p>
          <Link
            to="/login"
            className="inline-flex items-center gap-2 bg-swiss-black px-5 py-2.5 font-display text-xs font-semibold uppercase tracking-[0.14em] text-white transition-colors hover:bg-swiss-red"
          >
            <span>Proceed to Sign In</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      ) : (
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4" noValidate>
          {formError && <AlertBanner variant="error" message={formError} />}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="signup-name"
                className="block font-display text-xs font-semibold uppercase tracking-[0.14em] text-swiss-black"
              >
                Full Name
              </label>
              <input
                id="signup-name"
                type="text"
                autoComplete="name"
                disabled={submitting}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Jane Doe"
                className={`w-full border bg-white px-3.5 py-2.5 text-sm text-swiss-black placeholder:text-neutral-400 focus:outline-none disabled:bg-swiss-surface disabled:opacity-70 ${
                  fieldErrors.fullName ? 'border-swiss-red' : 'border-swiss-black focus:border-swiss-red'
                }`}
              />
              {fieldErrors.fullName && (
                <p className="font-mono text-[11px] text-swiss-red">{fieldErrors.fullName}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="signup-phone"
                className="block font-display text-xs font-semibold uppercase tracking-[0.14em] text-swiss-black"
              >
                Phone <span className="font-mono text-[10px] text-swiss-muted">(Optional)</span>
              </label>
              <input
                id="signup-phone"
                type="tel"
                autoComplete="tel"
                disabled={submitting}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+1 555 010 2020"
                className={`w-full border bg-white px-3.5 py-2.5 text-sm text-swiss-black placeholder:text-neutral-400 focus:outline-none disabled:bg-swiss-surface disabled:opacity-70 ${
                  fieldErrors.phone ? 'border-swiss-red' : 'border-swiss-black focus:border-swiss-red'
                }`}
              />
              {fieldErrors.phone && (
                <p className="font-mono text-[11px] text-swiss-red">{fieldErrors.phone}</p>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="signup-email"
              className="block font-display text-xs font-semibold uppercase tracking-[0.14em] text-swiss-black"
            >
              Email Address
            </label>
            <input
              id="signup-email"
              type="email"
              autoComplete="email"
              disabled={submitting}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com"
              className={`w-full border bg-white px-3.5 py-2.5 text-sm text-swiss-black placeholder:text-neutral-400 focus:outline-none disabled:bg-swiss-surface disabled:opacity-70 ${
                fieldErrors.email ? 'border-swiss-red' : 'border-swiss-black focus:border-swiss-red'
              }`}
            />
            {fieldErrors.email && (
              <p className="font-mono text-[11px] text-swiss-red">{fieldErrors.email}</p>
            )}
          </div>

          <PasswordInput
            id="signup-password"
            label="Password"
            autoComplete="new-password"
            disabled={submitting}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Create a strong password"
            hint="Minimum 8 characters with uppercase, lowercase, and a number."
            error={fieldErrors.password}
          />

          <PasswordInput
            id="signup-confirm-password"
            label="Confirm Password"
            autoComplete="new-password"
            disabled={submitting}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Re-enter your password"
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
                <span>Creating Account...</span>
              </>
            ) : (
              <>
                <span>Create USER Account</span>
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>

          <p className="pt-1 text-center text-xs text-swiss-muted">
            Already registered?{' '}
            <Link
              to="/login"
              className="font-mono uppercase tracking-wider text-swiss-black underline decoration-swiss-red underline-offset-4"
            >
              Sign in
            </Link>
          </p>
        </form>
      )}
    </AuthShell>
  );
}
