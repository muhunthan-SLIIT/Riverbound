// Danger check (rules v2.6, 2 Dec 2026): shown inside the river swim when the swimmer hits a danger.
// A Fish API picture from the server (our own image route, so the answer never leaks). The player counts
// the fish and the treasure chests:
//   both right -> "You escaped!" and the swim goes on
//   otherwise  -> 1 heart lost (decided by the server); at 0 hearts the expedition ends
// No coins or points. A timed trip gives the check the same timer as a crossing; the deadline is the server's.
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { MAX_HEARTS, type HazardAnswerResult, type HazardDTO } from '@riverbound/shared';
import { ApiError, newActionKey } from '../../services/apiClient.ts';
import { crossingApi } from '../../services/gameApi.ts';

/** Extra wait after the deadline before telling the server time is up (the server allows 2 s). */
const TIMEOUT_REPORT_DELAY_MS = 2500;

type Props = {
  hazard: HazardDTO;
  /** What the swimmer hit, for the heading. */
  danger: string;
  hearts: number;
  onResult: (result: HazardAnswerResult) => void;
  /** Close the check: back to swimming, or (after the last heart) to the expedition-failed page. */
  onDone: (failed: boolean) => void;
  /** The picture is really broken on the server: closed with no penalty, keep swimming. */
  onBroken: () => void;
};

function parseCount(raw: string): number | null {
  const t = raw.trim();
  return /^\d{1,2}$/.test(t) ? Number(t) : null;
}

export function DangerCheck({ hazard, danger, hearts, onResult, onDone, onBroken }: Props) {
  const [fish, setFish] = useState('');
  const [chests, setChests] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<HazardAnswerResult | null>(null);
  const [picture, setPicture] = useState<'loading' | 'ok' | 'checking' | 'unavailable'>('loading');
  const [now, setNow] = useState(() => Date.now());
  const answerKey = useRef(newActionKey());
  const timeoutSent = useRef(false);
  const firstInput = useRef<HTMLInputElement | null>(null);
  const doneButton = useRef<HTMLButtonElement | null>(null);

  useEffect(() => firstInput.current?.focus(), []);
  useEffect(() => {
    if (result) doneButton.current?.focus();
  }, [result]);

  const msLeft = hazard.deadline && !result ? new Date(hazard.deadline).getTime() - now : null;
  useEffect(() => {
    if (!hazard.deadline || result) return;
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [hazard.deadline, result]);

  const send = async (body: { fish: number; chests: number } | { timeout: true }) => {
    setBusy(true);
    setError(null);
    try {
      const res = await crossingApi.answerHazard(hazard.id, body, answerKey.current);
      answerKey.current = newActionKey();
      setResult(res);
      onResult(res);
    } catch (err) {
      const uncertain = err instanceof ApiError && (err.code === 'NETWORK' || err.status >= 500);
      if (!uncertain) answerKey.current = newActionKey(); // same key after a lost connection: never counted twice
      setError(err instanceof Error ? err.message : 'Could not send your answer.');
    } finally {
      setBusy(false);
    }
  };

  // Time up: tell the server once (it checks its own deadline).
  useEffect(() => {
    if (msLeft === null || timeoutSent.current || busy || result) return;
    if (msLeft <= -TIMEOUT_REPORT_DELAY_MS) {
      timeoutSent.current = true;
      void send({ timeout: true });
    }
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const f = parseCount(fish);
    const c = parseCount(chests);
    if (f === null || c === null) {
      setError('Enter two whole numbers from 0 to 99.');
      return;
    }
    void send({ fish: f, chests: c });
  };

  const onPictureError = async () => {
    setPicture('checking');
    try {
      await crossingApi.skipBrokenHazard(hazard.id, newActionKey());
      onBroken();
    } catch {
      setPicture('unavailable');
    }
  };

  const seconds = msLeft === null ? null : Math.max(0, Math.ceil(msLeft / 1000));
  const heartsNow = result ? result.campaign.hearts : hearts;

  return (
    <div className="swim__center swim__danger-wrap">
      <section className="danger" role="dialog" aria-modal="true" aria-labelledby="danger-title">
        <header className="danger__head">
          <p className="eyebrow danger__eyebrow">Danger check</p>
          <h3 id="danger-title" className="danger__title">
            {result ? (result.result === 'escaped' ? 'You escaped!' : result.failed ? 'The river was too strong.' : 'Caught!') : `You hit ${danger}! Count to escape.`}
          </h3>
          <p className="danger__meta">
            <span aria-label={`Hearts ${heartsNow} of ${MAX_HEARTS}`}>
              {'♥'.repeat(heartsNow)}
              <span className="danger__lost">{'♥'.repeat(Math.max(0, MAX_HEARTS - heartsNow))}</span>
            </span>
            {seconds !== null && (
              <span className={seconds <= 10 ? 'danger__timer danger__timer--low' : 'danger__timer'} role="timer" aria-live="off">
                {seconds > 0 ? `${seconds}s left` : "Time's up"}
              </span>
            )}
          </p>
        </header>

        <div className="danger__frame">
          <img
            src={hazard.imageUrl}
            alt="River picture with fish and treasure chests to count."
            width={660}
            height={360}
            className={picture === 'ok' ? 'danger__img' : 'danger__img danger__img--hidden'}
            onLoad={() => setPicture('ok')}
            onError={() => void onPictureError()}
          />
          {picture !== 'ok' && (
            <p className="danger__frame-state" role="status">
              {picture === 'unavailable' ? 'The picture did not load. Check your connection.' : 'Loading the picture…'}
            </p>
          )}
        </div>

        {result ? (
          <div className="danger__outcome" role="status">
            <p>
              The picture had {result.solution.fish} fish and {result.solution.chests} {result.solution.chests === 1 ? 'chest' : 'chests'}.
            </p>
            <p>
              {result.result === 'escaped'
                ? 'Nothing lost. Keep swimming!'
                : result.failed
                  ? 'That was your last heart. Your coins, fish, gear and crew are safe.'
                  : `You lost 1 heart${result.result === 'timeout' ? ' (time ran out)' : ''}. Hearts ${result.campaign.hearts} / ${MAX_HEARTS}.`}
            </p>
            <button ref={doneButton} type="button" className="btn btn-primary" onClick={() => onDone(result.failed)}>
              {result.failed ? 'Continue' : 'Keep swimming'}
            </button>
          </div>
        ) : (
          <form className="danger__form" onSubmit={submit} noValidate aria-busy={busy}>
            <label className="danger__field">
              <span>Fish</span>
              <input
                ref={firstInput}
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="off"
                value={fish}
                onChange={(e) => setFish(e.target.value)}
                disabled={busy}
              />
            </label>
            <label className="danger__field">
              <span>Treasure chests</span>
              <input inputMode="numeric" pattern="[0-9]*" autoComplete="off" value={chests} onChange={(e) => setChests(e.target.value)} disabled={busy} />
            </label>
            <button type="submit" className="btn btn-primary danger__submit" disabled={busy || picture !== 'ok'}>
              {busy ? 'Checking…' : 'Escape!'}
            </button>
          </form>
        )}
        {error && (
          <p className="form-alert danger__error" role="alert">
            {error}
          </p>
        )}
        <p className="danger__note">Both counts right: you escape. Otherwise you lose a heart. Danger checks never pay coins.</p>
      </section>
    </div>
  );
}
