// "Continue with Google" and (on Sign In) "Play as guest" buttons, then an "or" line before the email form.
// Apple sign-in was removed on 3 Dec 2026 (it needs a paid Apple Developer account); "Play as guest"
// takes its place. The guest button only appears where the page passes `guest`.
//
// Google: a normal link to /api/auth/google/start. The SERVER talks to Google (the client secret
// never reaches the browser), then sends the player back signed in.
// Logos: Google asks apps to use their OFFICIAL logo files (Google: "Don't create your
// own icon"). Save Google's G from https://developers.google.com/static/identity/images/g-logo.png
// as client/public/brand/google.png (or an SVG G from Google's signin-assets.zip as google.svg).
// Until a file is there, the button shows text only.
// The Google button uses Google's "light" button theme (white, grey border, 12px before the G,
// 10px after it), as Google's branding rules require for the colour G.
import { useEffect, useState } from 'react';
import { GUEST_SESSION_DAYS } from '@riverbound/shared';
import { authApi, GOOGLE_SIGN_IN_URL } from '../services/gameApi.ts';

type Providers = { google: boolean; apple: boolean } | null; // null while loading

/** Shows the first logo file that exists; shows nothing if none do. */
function BrandLogo({ sources, size }: { sources: string[]; size: number }) {
  const [index, setIndex] = useState(0);
  const src = sources[index];
  if (!src) return null;
  return <img src={src} alt="" aria-hidden="true" width={size} height={size} className="social__logo" onError={() => setIndex((i) => i + 1)} />;
}

const GOOGLE_LOGO = ['/brand/google.svg', '/brand/google.png'];
/** Play as guest: the page owns the request; this only draws the button. */
type GuestButton = { onClick: () => void; pending: boolean; disabled: boolean };

export function SocialSignIn({ guest }: { guest?: GuestButton } = {}) {
  const [providers, setProviders] = useState<Providers>(null);

  useEffect(() => {
    const controller = new AbortController();
    authApi
      .providers(controller.signal)
      .then(setProviders)
      .catch(() => {
        if (!controller.signal.aborted) setProviders({ google: false, apple: false });
      });
    return () => controller.abort();
  }, []);

  const googleReady = providers?.google === true;

  return (
    <div className="social">
      {googleReady ? (
        <a href={GOOGLE_SIGN_IN_URL} className="social__btn social__btn--google">
          <BrandLogo sources={GOOGLE_LOGO} size={24} />
          Continue with Google
        </a>
      ) : (
        <button type="button" className="social__btn social__btn--google" disabled aria-describedby="google-note">
          <BrandLogo sources={GOOGLE_LOGO} size={24} />
          {providers === null ? 'Checking Google…' : 'Continue with Google'}
        </button>
      )}
      {providers !== null && !googleReady && (
        <p id="google-note" className="social__note">
          Google sign-in is not switched on for this server yet.
        </p>
      )}

      {guest && (
        <>
          <button
            type="button"
            className="social__btn social__btn--guest"
            onClick={guest.onClick}
            disabled={guest.disabled || guest.pending}
            aria-busy={guest.pending}
            aria-describedby="guest-note"
          >
            {guest.pending ? 'Starting…' : 'Play as guest'}
          </button>
          <p id="guest-note" className="social__note">
            No account needed. Your journey stays on this browser for {GUEST_SESSION_DAYS} days; save it to an account any time in Settings.
          </p>
        </>
      )}

      <div className="social__divider" role="separator" aria-label="or sign in with email">
        <span>or</span>
      </div>
    </div>
  );
}

/** Messages for /login?error=... after coming back from Google. */
export const SOCIAL_ERRORS: Record<string, string> = {
  google_cancelled: 'Google sign-in was cancelled. Nothing changed.',
  google_expired: 'That Google sign-in took too long or was opened in another tab. Please try again.',
  google_failed: 'Google sign-in did not work. Please try again, or sign in with your email.',
  google_email_taken: 'This email is already linked to a different Google account.',
  google_off: 'Google sign-in is not switched on for this server yet.',
};
