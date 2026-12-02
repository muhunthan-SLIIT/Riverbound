// Guest play (3 Dec 2026): the two pieces of the interface that guests need.
//   SignOutButton    signs out; for a guest it first asks, because a guest cannot sign back in and the
//                    worker later deletes the journey.
//   SaveGuestForm    "Save my progress": gives the guest an email and password (POST /api/auth/guest/save).
//                    The explorer name and journey are kept; the server starts a fresh session.
import { useState, type FormEvent } from 'react';
import { GUEST_SESSION_DAYS, PASSWORD_HINT, validateSaveGuest, type FieldErrors, type SaveGuestInput } from '@riverbound/shared';
import { useSession } from '../../hooks/SessionContext.tsx';
import { authApi } from '../../services/gameApi.ts';
import { ConfirmDialog } from '../ConfirmDialog.tsx';
import { TextField } from '../TextField.tsx';

export function SignOutButton({ className, label = 'Sign Out', onSignedOut }: { className: string; label?: string; onSignedOut: () => void }) {
  const { user, signOut } = useSession();
  const [asking, setAsking] = useState(false);
  const [pending, setPending] = useState(false);

  const doSignOut = () => {
    setPending(true);
    void signOut().finally(onSignedOut);
  };

  return (
    <>
      <button type="button" className={className} disabled={pending} aria-busy={pending} onClick={() => (user?.guest ? setAsking(true) : doSignOut())}>
        {pending ? 'Signing out…' : label}
      </button>
      <ConfirmDialog
        open={asking}
        title="End your guest journey?"
        confirmLabel="Sign out and lose it"
        cancelLabel="Keep playing"
        danger
        pending={pending}
        onConfirm={doSignOut}
        onCancel={() => setAsking(false)}
      >
        <p>
          You are playing as a guest, so there is no password to sign back in with. If you sign out, this journey can never be opened again and
          will be deleted.
        </p>
        <p>To keep it, choose Keep playing and use Save my progress in Settings first.</p>
      </ConfirmDialog>
    </>
  );
}

const EMPTY: SaveGuestInput = { email: '', password: '', confirmPassword: '' };

export function SaveGuestForm() {
  const { setUser } = useSession();
  const [values, setValues] = useState<SaveGuestInput>(EMPTY);
  const [errors, setErrors] = useState<FieldErrors<SaveGuestInput>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const update = (field: keyof SaveGuestInput) => (value: string) => {
    setValues((v) => ({ ...v, [field]: value }));
    if (errors[field]) setErrors((e) => ({ ...e, [field]: undefined }));
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (pending) return;
    setFormError(null);
    const found = validateSaveGuest(values);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      requestAnimationFrame(() => document.querySelector<HTMLInputElement>('.guest-save [aria-invalid="true"]')?.focus());
      return;
    }
    setPending(true);
    try {
      const { user } = await authApi.saveGuest({ ...values, email: values.email.trim() });
      setValues(EMPTY);
      setUser(user); // now a full account: this form disappears and the account details show the email
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Could not save your progress. Please try again.');
    } finally {
      setPending(false);
    }
  };

  return (
    <form className="guest-save" noValidate onSubmit={submit} aria-busy={pending} aria-labelledby="guest-save-title">
      <h3 id="guest-save-title" className="guest-save__title">
        Save my progress
      </h3>
      <p className="settings__text">
        You are playing as a guest. Your journey is kept on this browser for {GUEST_SESSION_DAYS} days. Add an email and password to keep it for
        good and sign in from any device.
      </p>
      {formError && (
        <p className="form-alert" role="alert">
          {formError}
        </p>
      )}
      <TextField
        label="Email address"
        name="email"
        type="email"
        autoComplete="email"
        inputMode="email"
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
        autoComplete="new-password"
        value={values.password}
        onChange={(e) => update('password')(e.target.value)}
        error={errors.password}
        disabled={pending}
        required
      />
      <TextField
        label="Confirm password"
        name="confirmPassword"
        type="password"
        autoComplete="new-password"
        value={values.confirmPassword}
        onChange={(e) => update('confirmPassword')(e.target.value)}
        error={errors.confirmPassword}
        disabled={pending}
        required
      />
      <p className="settings__hint">{PASSWORD_HINT}</p>
      <button type="submit" className="btn btn-primary" disabled={pending} aria-busy={pending}>
        {pending ? 'Saving…' : 'Save my progress'}
      </button>
    </form>
  );
}
