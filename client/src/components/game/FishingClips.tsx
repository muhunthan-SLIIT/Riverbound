// Fishing videos (presentation only, 2 Dec 2026). The chosen explorer (Alex or Finn) casts the hand net,
// waits, and lifts it: with fish when the server has confirmed the catch, empty when it failed.
// The animation never decides or grants anything; the page only picks which clip to play AFTER the
// server's answer.
//
// The clips are 1440 x 900, exactly like the still fishing painting behind them, and are shown with
// object-fit: cover (centred), the same crop as the painting (AnimatedRiverScene with `still`). Every
// clip starts and ends on the same pose as the painting, so switching between painting and video
// cannot be seen:
//   painting (ready) -> cast -> [holds on the last frame: net in the water] -> lift / liftEmpty -> painting
//
// Preloading (3 Dec 2026): the explorer's three clips are first downloaded with XMLHttpRequest progress
// events (services/preload.ts) and played from memory, so the first cast never stutters. The page shows
// the progress (onLoadProgress). If the download fails, the clips simply stream from the server instead.
// With reduced motion nothing is downloaded: the clips are never played.
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { CharacterId } from '@riverbound/shared';
import { fishingClips } from '../../assets/art.ts';
import { preloadWithProgress } from '../../services/preload.ts';
import { prefersReducedMotion } from './NetCastAnimation.tsx';

export type FishingClip = 'cast' | 'lift' | 'liftEmpty';

export type FishingClipsHandle = {
  /** Plays a clip from the start; resolves when it has finished (or could not play). */
  play: (clip: FishingClip) => Promise<void>;
  /** Back to the still painting. */
  hide: () => void;
};

/** The clips are slowed-down AI video; 1.5x feels like a natural, quick cast. */
const PLAYBACK_RATE = 1.5;
const CLIPS: FishingClip[] = ['cast', 'lift', 'liftEmpty'];

type Props = {
  character: CharacterId;
  /** Download progress 0..1 while the clips preload; null when there is nothing (more) to show. */
  onLoadProgress?: (fraction: number | null) => void;
};

export const FishingClips = forwardRef<FishingClipsHandle, Props>(function FishingClips({ character, onLoadProgress }, ref) {
  const videos = useRef<Partial<Record<FishingClip, HTMLVideoElement | null>>>({});
  const [shown, setShown] = useState<FishingClip | null>(null);
  const [src, setSrc] = useState<Record<FishingClip, string> | null>(null);
  const progressRef = useRef(onLoadProgress);
  progressRef.current = onLoadProgress;

  useEffect(() => {
    const direct = fishingClips[character];
    if (prefersReducedMotion()) {
      setSrc(direct);
      progressRef.current?.(null);
      return;
    }
    const controller = new AbortController();
    let blobUrls: string[] = [];
    preloadWithProgress(
      CLIPS.map((clip) => direct[clip]),
      (fraction) => progressRef.current?.(fraction),
      controller.signal,
    )
      .then((urls) => {
        blobUrls = urls;
        if (controller.signal.aborted) return;
        setSrc({ cast: urls[0] ?? direct.cast, lift: urls[1] ?? direct.lift, liftEmpty: urls[2] ?? direct.liftEmpty });
        progressRef.current?.(null);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setSrc(direct); // preloading failed: stream the clips from the server instead
        progressRef.current?.(null);
      });
    return () => {
      controller.abort();
      blobUrls.forEach((url) => URL.revokeObjectURL(url)); // free the memory when leaving the page
      setSrc(null);
    };
  }, [character]);

  const play = useCallback((clip: FishingClip) => {
    const video = videos.current[clip];
    if (!video) return Promise.resolve();
    return new Promise<void>((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        window.clearTimeout(safety);
        video.removeEventListener('ended', finish);
        video.removeEventListener('error', finish);
        video.removeEventListener('playing', show);
        resolve();
      };
      // Show this clip only once it is really playing, so the previous frame stays until then (no flash).
      const show = () => setShown(clip);
      // Never hang the catch on a video: give up a little after the clip should have ended.
      const seconds = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 4;
      const safety = window.setTimeout(finish, (seconds / PLAYBACK_RATE) * 1000 + 1500);
      video.addEventListener('ended', finish);
      video.addEventListener('error', finish);
      video.addEventListener('playing', show);
      video.currentTime = 0;
      video.playbackRate = PLAYBACK_RATE;
      video.play().catch(finish); // e.g. the browser blocked playback: the catch still works, just without video
    });
  }, []);

  useImperativeHandle(ref, () => ({ play, hide: () => setShown(null) }), [play]);

  return (
    <div className="fishclip" aria-hidden="true">
      {src &&
        CLIPS.map((clip) => (
        <video
          key={`${character}-${clip}`}
          ref={(el) => {
            videos.current[clip] = el;
          }}
          className={`fishclip__video${shown === clip ? ' is-shown' : ''}`}
          src={src[clip]}
          muted
          playsInline
          preload="auto"
          disablePictureInPicture
          tabIndex={-1}
        />
      ))}
    </div>
  );
});
