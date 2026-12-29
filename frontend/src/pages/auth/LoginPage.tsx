import { FormEvent, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, Loader2, ShieldCheck, UserCheck, Users } from 'lucide-react';
import { AuthShell } from '../../components/auth/AuthShell';
import { AlertBanner } from '../../components/ui/AlertBanner';
import { PasswordInput } from '../../components/ui/PasswordInput';
import { getDashboardPathForRole } from '../../context/authContext';
import { useAuth } from '../../context/useAuth';
import { extractApiErrorMessage } from '../../lib/api';
import { UserRole } from '../../types/auth';
import {
  validateEmailField,
  validatePasswordRequired,
} from '../../lib/validation';

const DEMO_ROLE_OPTIONS: Array<{
  role: UserRole;
  label: string;
  caption: string;
}> = [
  { role: 'USER', label: 'Demo USER', caption: 'Lost reports & claims' },
  { role: 'STAFF', label: 'Demo STAFF', caption: 'Intake & verification' },
  { role: 'ADMIN', label: 'Demo ADMIN', caption: 'Sandbox oversight' },
];

interface LocationState {
  from?: { pathname?: string };
  passwordResetSuccess?: boolean;
}

export function LoginPage() {
  const { login, demoLogin } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const state = (location.state as LocationState | null) ?? null;

  const callbackFeedback = useMemo(() => {
    const hashParams = new URLSearchParams(
      location.hash.startsWith('#') ? location.hash.slice(1) : location.hash,
    );
    const queryParams = new URLSearchParams(location.search);
    const errDesc =
      hashParams.get('error_description') ||
      queryParams.get('error_description') ||
      hashParams.get('error') ||
      queryParams.get('error');
    if (errDesc) {
      return {
        variant: 'error' as const,
        message: `Email verification link error: ${errDesc.replace(/\+/g, ' ')}`,
      };
    }
    const typeParam = hashParams.get('type') || queryParams.get('type');
    const hasToken = Boolean(
      hashParams.get('access_token') || queryParams.get('access_token'),
    );
    if (typeParam === 'signup' || (hasToken && !typeParam)) {
      return {
        variant: 'success' as const,
        message: 'Email verified successfully. Please sign in with your registered credentials.',
      };
    }
    return null;
  }, [location.hash, location.search]);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{
    email?: string | null;
    password?: string | null;
  }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [demoLoadingRole, setDemoLoadingRole] = useState<UserRole | null>(null);
  const submitLockRef = useRef(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitLockRef.current) {
      return;
    }

    setFormError(null);

    const emailError = validateEmailField(email);
    const passwordError = validatePasswordRequired(password);

    if (emailError || passwordError) {
      setFieldErrors({ email: emailError, password: passwordError });
      return;
    }

    setFieldErrors({});
    submitLockRef.current = true;
    setSubmitting(true);

    try {
      const result = await login({ email: email.trim(), password });
      const targetDashboard = getDashboardPathForRole(result.profile.role);
      const fromPath = state?.from?.pathname;
      navigate(
        fromPath && fromPath.startsWith('/dashboard') ? fromPath : targetDashboard,
        { replace: true },
      );
    } catch (error) {
      setFormError(extractApiErrorMessage(error, 'Unable to sign in.'));
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  const handleDemoLogin = async (role: UserRole) => {
    if (submitLockRef.current) {
      return;
    }

    setFormError(null);
    setFieldErrors({});
    submitLockRef.current = true;
    setDemoLoadingRole(role);

    try {
      const result = await demoLogin(role);
      const targetDashboard = getDashboardPathForRole(result.profile.role);
      navigate(targetDashboard, { replace: true });
    } catch (error) {
      setFormError(extractApiErrorMessage(error, `Unable to sign in as Demo ${role}.`));
    } finally {
      submitLockRef.current = false;
      setDemoLoadingRole(null);
    }
  };

  const isBusy = submitting || demoLoadingRole !== null;

  return (
    <AuthShell
      index="01"
      eyebrow="Authentication"
      title="Sign in to your workspace"
      subtitle="Access your role-verified ReClaim portal using your registered email and password."
      asideTitle="Access & Session Policy"
      asidePoints={[
        'Authentication is verified against Supabase Auth and public.profiles.',
        'Routes redirect strictly by your database role (USER, STAFF, or ADMIN).',
        'Expired sessions refresh automatically or return you cleanly to login.',
      ]}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5" noValidate>
        {state?.passwordResetSuccess && (
          <AlertBanner
            variant="success"
            message="Password updated successfully. Sign in with your new password."
          />
        )}

        {callbackFeedback && (
          <AlertBanner
            variant={callbackFeedback.variant}
            message={callbackFeedback.message}
          />
        )}

        {formError && <AlertBanner variant="error" message={formError} />}

        <div className="space-y-1.5">
          <label
            htmlFor="login-email"
            className="block font-display text-xs font-semibold uppercase tracking-[0.14em] text-swiss-black"
          >
            Email Address
          </label>
          <input
            id="login-email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@example.com"
            className={`w-full border bg-white px-3.5 py-2.5 text-sm text-swiss-black placeholder:text-neutral-400 focus:outline-none ${
              fieldErrors.email
                ? 'border-swiss-red focus:border-swiss-red'
                : 'border-swiss-black focus:border-swiss-red'
            }`}
          />
          {fieldErrors.email && (
            <p className="font-mono text-[11px] text-swiss-red">{fieldErrors.email}</p>
          )}
        </div>

        <PasswordInput
          id="login-password"
          label="Password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Enter your password"
          error={fieldErrors.password}
        />

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <Link
            to="/forgot-password"
            className="py-1 font-mono uppercase tracking-wider text-swiss-black underline decoration-swiss-line underline-offset-4 hover:decoration-swiss-red"
          >
            Forgot password?
          </Link>
          <Link
            to="/signup"
            className="py-1 font-mono uppercase tracking-wider text-swiss-red hover:underline"
          >
            Create account
          </Link>
        </div>

        <button
          type="submit"
          disabled={isBusy}
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 bg-swiss-red px-5 py-3 font-display text-xs font-semibold uppercase tracking-[0.16em] text-white transition-colors hover:bg-swiss-red-dark disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Signing In...</span>
            </>
          ) : (
            <>
              <span>Sign In</span>
              <ArrowRight className="h-4 w-4" />
            </>
          )}
        </button>
      </form>

      <div className="mt-6 space-y-3 border-t border-swiss-line pt-5">
        <div className="flex items-center justify-between gap-2">
          <p className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-swiss-black">
            Demo Sandbox Access
          </p>
          <span className="border border-swiss-red px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-swiss-red">
            Isolated Data
          </span>
        </div>

        <p className="text-xs leading-relaxed text-swiss-muted">
          Launch an instant pre-confirmed Supabase session scoped to seeded demo records. Production accounts remain strictly isolated.
        </p>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {DEMO_ROLE_OPTIONS.map((option) => {
            const loadingThis = demoLoadingRole === option.role;
            const Icon =
              option.role === 'ADMIN'
                ? ShieldCheck
                : option.role === 'STAFF'
                  ? UserCheck
                  : Users;

            return (
              <button
                key={option.role}
                type="button"
                disabled={isBusy}
                onClick={() => void handleDemoLogin(option.role)}
                className="flex min-h-[56px] flex-col items-start justify-center gap-1 border border-swiss-black bg-white px-3 py-2.5 text-left transition-colors hover:border-swiss-red hover:bg-swiss-surface disabled:cursor-not-allowed disabled:opacity-60"
              >
                <span className="flex w-full items-center justify-between font-display text-[11px] font-bold uppercase tracking-[0.12em] text-swiss-black">
                  <span>{option.label}</span>
                  {loadingThis ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-swiss-red" />
                  ) : (
                    <Icon className="h-3.5 w-3.5 text-swiss-red" />
                  )}
                </span>
                <span className="font-mono text-[10px] text-swiss-muted">
                  {option.caption}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </AuthShell>
  );
}
