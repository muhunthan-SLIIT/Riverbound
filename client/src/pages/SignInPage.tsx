// Page 04: Sign In (Figma node 18:518, re-ordered at the author's request on 16 Nov 2026):
// Continue with Google, Play as guest, "or", then email and password.
// Email sign-in uses POST /api/auth/login. A wrong email or password always shows the same
// message, so nobody can find out which emails have accounts.
// Google sign-in is a full-page trip through the server; on failure the server sends the player
// back here with ?error=..., which is shown as a friendly message.
// Play as guest (3 Dec 2026): POST /api/auth/guest makes a server account with no email or password and
// signs the player in with the usual session cookie. "Save my progress" in Settings turns it into a full account.
import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { validateSignIn, type FieldErrors, type SignInInput } from '@riverbound/shared';
import { AuthLayout } from '../components/AuthLayout.tsx';
import { SocialSignIn, SOCIAL_ERRORS } from '../components/SocialSignIn.tsx';
import { TextField } from '../components/TextField.tsx';
import { useSession } from '../hooks/SessionContext.tsx';
import { authApi } from '../services/gameApi.ts';
import { paths } from '../routes/paths.ts';

/** Only return to a page inside the game after signing in (never an outside address). */
function safeReturnPath(state: unknown): string {
  const from = (state as { from?: unknown } | null)?.from;
  return typeof from === 'string' && from.startsWith('/campaigns') ? from : paths.campaigns;
}

export function SignInPage() {
  const { status, setUser } = useSession();
  const navigate = useNavigate();
  const location = useLocation();
  const [values, setValues] = useState<SignInInput>({ email: '', password: '' });
  const [errors, setErrors] = useState<FieldErrors<SignInInput>>({});
  const [formError, setFormError] = useState<string | null>(() => {
    const code = new URLSearchParams(location.search).get('error');
    return code ? (SOCIAL_ERRORS[code] ?? SOCIAL_ERRORS.google_failed ?? null) : null;
  });
  const [pending, setPending] = useState(false);
  const [guestPending, setGuestPending] = useState(false);

  const returnTo = safeReturnPath(location.state);
  if (status === 'signed_in') return <Navigate to={returnTo} replace />;

  const update = (field: keyof SignInInput) => (value: string) => {
    setValues((v) => ({ ...v, [field]: value }));
    if (errors[field]) setErrors((e) => ({ ...e, [field]: undefined }));
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (pending) return;
    setFormError(null);
    const found = validateSignIn(values);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      requestAnimationFrame(() => document.querySelector<HTMLInputElement>('[aria-invalid="true"]')?.focus());
      return;
    }

    setPending(true);
    try {
      const { user } = await authApi.login({ email: values.email.trim(), password: values.password });
      setUser(user);
      navigate(returnTo, { replace: true });
    } catch (error) {
      // The server sends a safe message: "Email or password is incorrect.", "Too many requests…" or a connection message.
      setFormError(error instanceof Error ? error.message : 'Something went wrong. Please try again.');
    } finally {
      setPending(false);
    }
  };

  const playAsGuest = async () => {
    if (pending || guestPending) return;
    setFormError(null);
    setGuestPending(true);
    try {
      const { user } = await authApi.guest();
      setUser(user);
      navigate(paths.campaigns, { replace: true });
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Could not start a guest journey. Please try again.');
      setGuestPending(false);
    }
  };

  return (
    <AuthLayout
      headline={['Welcome back,', 'explorer.']}
      subline="Your crew is counting on you."
      cardTitle="Sign In"
      cardIntro="Pick up your journey where you left it."
    >
      {formError && (
        <p className="form-alert auth__alert" role="alert">
          {formError}
        </p>
      )}
      <SocialSignIn guest={{ onClick: () => void playAsGuest(), pending: guestPending, disabled: pending }} />

      <form className="auth__form auth__form--after-social" noValidate onSubmit={submit} aria-busy={pending}>
        <TextField
          label="Email address"
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          placeholder="alex@example.com"
          value={values.email}
          onChange={(e) => update('email')(e.target.value)}
          error={errors.email}
          disabled={pending}
          required
        />
        <TextField
          label="Password"
          name="password"
          type="password"
          autoComplete="current-password"
          value={values.password}
          onChange={(e) => update('password')(e.target.value)}
          error={errors.password}
          disabled={pending}
          required
        />

        <button type="submit" className="btn btn-primary auth__submit" disabled={pending}>
          {pending ? 'Signing in…' : 'Sign In'}
        </button>
        <p className="auth__hint">Made your account with Google? Use Continue with Google above.</p>
      </form>

      <div className="auth__links">
        <Link to={paths.register} className="btn btn-chip btn-block">
          New here?&nbsp;<strong>Register</strong>
        </Link>
      </div>
    </AuthLayout>
  );
}
