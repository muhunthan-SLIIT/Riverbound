// Public share page: /share/<token> (3 Dec 2026). Anyone can open it without signing in. The server checks
// the JWT's signature and expiry (GET /api/share/:token) and returns only the public result.
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { CompanionId, ShareDTO } from '@riverbound/shared';
import { portraits } from '../assets/art.ts';
import { SceneBackground } from '../components/SceneBackground.tsx';
import { ApiError } from '../services/apiClient.ts';
import { shareApi } from '../services/gameApi.ts';
import { paths } from '../routes/paths.ts';
import '../styles/pages/escape.css';

const CREW_NAMES: Record<CompanionId, string> = { mira: 'Mira', jonah: 'Jonah', tess: 'Tess' };

type Load = { status: 'loading' } | { status: 'ready'; share: ShareDTO } | { status: 'error'; message: string };

export function SharePage() {
  const { token = '' } = useParams();
  const [load, setLoad] = useState<Load>({ status: 'loading' });

  useEffect(() => {
    const controller = new AbortController();
    shareApi
      .read(token, controller.signal)
      .then(({ share }) => setLoad({ status: 'ready', share }))
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        const message =
          error instanceof ApiError && error.code === 'SHARE_EXPIRED'
            ? 'This share link has expired.'
            : error instanceof ApiError && error.code === 'SHARE_INVALID'
              ? 'This share link is not valid. It may have been copied incompletely.'
              : 'Could not open this share link. Please try again.';
        setLoad({ status: 'error', message });
      });
    return () => controller.abort();
  }, [token]);

  return (
    <div className="scene escape">
      <SceneBackground scene="finalEscape" />
      <main className="escape__main">
        <section className="escape__card" aria-labelledby="share-title" aria-busy={load.status === 'loading'}>
          {load.status === 'loading' && (
            <p className="escape__text" role="status">
              Opening the journey…
            </p>
          )}
          {load.status === 'error' && (
            <>
              <h1 id="share-title" className="escape__title escape__title--small">
                {load.message}
              </h1>
              <Link to={paths.welcome} className="btn btn-primary escape__primary">
                Play Riverbound
              </Link>
            </>
          )}
          {load.status === 'ready' && (
            <>
              <p className="eyebrow escape__eyebrow">A shared journey</p>
              <h1 id="share-title" className="escape__title escape__title--small">
                {load.share.explorerName} made it home.
              </h1>
              <p className="escape__score">{load.share.score.toLocaleString('en-GB')}</p>
              <p className="escape__breakdown">
                <span className="escape__label">Total score</span>
                {load.share.perfectRate !== null && <> · {load.share.perfectRate}% perfect crossings</>}
                <br />
                Finished {new Date(load.share.finishedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}
              </p>
              <ul className="escape__crew" aria-label="The crew">
                <li>
                  <img src={portraits[load.share.character]} alt={load.share.explorerName} width={72} height={72} />
                </li>
                {load.share.crew.map((id) => (
                  <li key={id}>
                    <img src={portraits[id]} alt={CREW_NAMES[id]} width={72} height={72} />
                  </li>
                ))}
              </ul>
              <Link to={paths.welcome} className="btn btn-primary escape__primary">
                Play Riverbound
              </Link>
            </>
          )}
        </section>
      </main>
    </div>
  );
}
