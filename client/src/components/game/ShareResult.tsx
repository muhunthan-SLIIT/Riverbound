// "Share my result" on the Final Escape page (3 Dec 2026). Asks the server for a signed share link (a JWT,
// see server/src/services/share.service.ts) and shows it with a Copy button. Anyone can open the link
// without signing in; it shows only the public result.
import { useState } from 'react';
import { shareApi } from '../../services/gameApi.ts';

type State = { kind: 'idle' } | { kind: 'pending' } | { kind: 'ready'; url: string; expiresAt: string; copied: boolean } | { kind: 'error'; message: string };

export function ShareResult({ campaignId }: { campaignId: string }) {
  const [state, setState] = useState<State>({ kind: 'idle' });

  const create = async () => {
    setState({ kind: 'pending' });
    try {
      const { path, expiresAt } = await shareApi.create(campaignId);
      setState({ kind: 'ready', url: `${window.location.origin}${path}`, expiresAt, copied: false });
    } catch (error) {
      setState({ kind: 'error', message: error instanceof Error ? error.message : 'Could not make a share link.' });
    }
  };

  const copy = async (url: string, expiresAt: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setState({ kind: 'ready', url, expiresAt, copied: true });
    } catch {
      // Clipboard blocked (e.g. no permission): the link is still selectable in the box.
      document.querySelector<HTMLInputElement>('.share-result__url')?.select();
    }
  };

  return (
    <div className="share-result">
      {state.kind !== 'ready' && (
        <button type="button" className="btn btn-secondary share-result__btn" onClick={() => void create()} disabled={state.kind === 'pending'} aria-busy={state.kind === 'pending'}>
          {state.kind === 'pending' ? 'Making your link…' : 'Share my result'}
        </button>
      )}
      {state.kind === 'ready' && (
        <>
          <label className="share-result__label" htmlFor="share-url">
            Your share link
          </label>
          <div className="share-result__row">
            <input id="share-url" className="share-result__url" type="text" readOnly value={state.url} onFocus={(e) => e.currentTarget.select()} />
            <button type="button" className="btn btn-primary share-result__copy" onClick={() => void copy(state.url, state.expiresAt)}>
              {state.copied ? 'Copied' : 'Copy'}
            </button>
          </div>
          <p className="share-result__note" role="status">
            {state.copied ? 'Link copied. ' : ''}Anyone with this link can see your score and crew until{' '}
            {new Date(state.expiresAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}. It never shows your email.
          </p>
        </>
      )}
      {state.kind === 'error' && (
        <p className="form-alert" role="alert">
          {state.message}
        </p>
      )}
    </div>
  );
}
