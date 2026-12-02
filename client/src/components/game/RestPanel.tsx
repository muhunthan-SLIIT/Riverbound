// Campfire rest panel (rules v2.8, 3 Dec 2026). Opens when the explorer reaches the campfire.
// The explorer sits by the fire and hearts come back one at a time: the 1st after 2 minutes, the 2nd after
// 3 more, the 3rd after 5 more. The server keeps the clock (campaign.rest.elapsedMs is measured there), so
// this panel only counts on from the server's figure; it never decides how many hearts there are.
//   Stand up                    -> POST /camp/rest/stop: keep the hearts earned so far
//   Keep resting while I explore -> close the panel; the rest goes on (collected later, or when leaving on a trip)
// When every missing heart is back, the panel collects them by itself.
import { useCallback, useEffect, useRef, useState } from 'react';
import { MAX_HEARTS, REST_HEART_MINUTES, restProgress, type CampaignDTO } from '@riverbound/shared';
import { newActionKey } from '../../services/apiClient.ts';
import { campApi } from '../../services/gameApi.ts';

const clock = (ms: number) => {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
};

type Props = { campaign: CampaignDTO; setCampaign: (c: CampaignDTO) => void; onClose: () => void };

export function RestPanel({ campaign: c, setCampaign, onClose }: Props) {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [, setTick] = useState(0);
  const received = useRef(performance.now());
  const startedOnce = useRef(false);
  const collecting = useRef(false);
  const startKey = useRef(newActionKey());
  const closeRef = useRef<HTMLButtonElement | null>(null);

  // A new rest snapshot from the server: count on from the moment it arrived.
  useEffect(() => {
    received.current = performance.now();
  }, [c.rest]);

  // Sit down as soon as the panel opens (if any heart is missing and not already resting).
  useEffect(() => {
    if (startedOnce.current || c.rest || c.hearts >= MAX_HEARTS) return;
    startedOnce.current = true;
    setPending(true);
    campApi
      .restStart(c.id, startKey.current)
      .then(({ campaign }) => setCampaign(campaign))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not sit down by the fire.'))
      .finally(() => setPending(false));
  }, [c.id, c.rest, c.hearts, setCampaign]);

  // Redraw once a second while resting.
  useEffect(() => {
    if (!c.rest) return;
    const id = window.setInterval(() => setTick((t) => t + 1), 1000);
    return () => window.clearInterval(id);
  }, [c.rest]);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const elapsed = c.rest ? c.rest.elapsedMs + (performance.now() - received.current) : 0;
  const progress = c.rest ? restProgress(c.rest.heartsAtStart, elapsed) : null;
  const heartsNow = progress ? progress.hearts : c.hearts;

  const standUp = useCallback(
    async (auto: boolean) => {
      if (collecting.current) return;
      collecting.current = true;
      setPending(true);
      setError(null);
      try {
        const { heartsGained, campaign } = await campApi.restStop(c.id, newActionKey());
        setCampaign(campaign);
        setMessage(
          auto
            ? `Fully rested. Hearts ${campaign.hearts} / ${MAX_HEARTS}.`
            : heartsGained > 0
              ? `You stand up with ${heartsGained} more ${heartsGained === 1 ? 'heart' : 'hearts'}. Hearts ${campaign.hearts} / ${MAX_HEARTS}.`
              : `You stand up. No heart came back yet. Hearts ${campaign.hearts} / ${MAX_HEARTS}.`,
        );
        if (!auto) onClose();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not stand up. Please try again.');
      } finally {
        collecting.current = false;
        setPending(false);
      }
    },
    [c.id, setCampaign, onClose],
  );

  // Every missing heart is back: collect them by itself.
  const done = progress?.done === true && (progress?.needed ?? 0) > 0;
  useEffect(() => {
    if (done) void standUp(true);
  }, [done, standUp]);

  const segmentStart = progress && progress.earned > 0 ? (REST_HEART_MINUTES.slice(0, progress.earned).reduce((a, m) => a + m, 0) * 60_000) : 0;
  const nextAt = progress?.nextHeartAtMs ?? null;
  const segmentPct = nextAt !== null ? Math.min(100, Math.max(0, ((elapsed - segmentStart) / (nextAt - segmentStart)) * 100)) : 100;

  return (
    <div className="rest" role="dialog" aria-modal="false" aria-labelledby="rest-title">
      <div className="rest__fire" aria-hidden="true">
        <span className="rest__flame" />
      </div>
      <h2 id="rest-title" className="rest__title">
        {c.rest ? 'Resting by the campfire' : heartsNow >= MAX_HEARTS ? 'Fully rested' : 'The campfire'}
      </h2>

      <p className="rest__hearts" aria-label={`Hearts ${heartsNow} of ${MAX_HEARTS}`}>
        {Array.from({ length: MAX_HEARTS }, (_, i) => (
          <span key={i} className={i < heartsNow ? 'rest__heart rest__heart--full' : 'rest__heart'} aria-hidden="true">
            ♥
          </span>
        ))}
        <span className="rest__count" aria-hidden="true">
          {heartsNow} / {MAX_HEARTS}
        </span>
      </p>

      {c.rest && nextAt !== null && (
        <>
          <p className="rest__next">
            Next heart in <strong>{clock(nextAt - elapsed)}</strong>
          </p>
          <div className="rest__bar" aria-hidden="true">
            <span style={{ width: `${segmentPct}%` }} />
          </div>
          {progress && progress.fullAtMs > (nextAt ?? 0) && <p className="rest__full-at">Fully rested in {clock(progress.fullAtMs - elapsed)}</p>}
        </>
      )}

      <p className="rest__rule">
        Sit by the fire to recover: 1st heart {REST_HEART_MINUTES[0]} min, 2nd {REST_HEART_MINUTES[1]} min more, 3rd {REST_HEART_MINUTES[2]} min more. The rest
        goes on while you explore the camp.
      </p>

      <p className="rest__status" role="status">
        {message ?? (pending && !c.rest ? 'Sitting down…' : '')}
      </p>
      {error && (
        <p className="form-alert" role="alert">
          {error}
        </p>
      )}

      <div className="rest__actions">
        {c.rest && (
          <button type="button" className="btn btn-primary" onClick={() => void standUp(false)} disabled={pending}>
            Stand up{progress && progress.earned > 0 ? ` (+${progress.earned} ${progress.earned === 1 ? 'heart' : 'hearts'})` : ''}
          </button>
        )}
        <button type="button" className="btn btn-secondary" onClick={onClose} ref={closeRef}>
          {c.rest ? 'Keep resting while I explore' : 'Close'}
        </button>
      </div>
    </div>
  );
}
