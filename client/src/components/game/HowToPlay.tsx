// "How to play" guides (3 Dec 2026): a short pop-up with steps and a sample video for the three Fish API
// activities. Each opens by itself the first time (then a "How to play" button reopens it):
//   feeding   at the feeding question (no timer)
//   crossing  on the Route page, BEFORE a timed crossing starts (on the crossing page it only opens on request,
//             because a crossing timer keeps running)
//   swim      on the river swim's start screen (the 3-2-1 countdown waits while it is open)
// Which guides were seen is a small setting in this browser (localStorage), listed in Help → Cookies & privacy.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { CHEST_LOOT_COINS, FEED_BONUS_COINS, POINTS_PARTIAL, POINTS_PERFECT } from '@riverbound/shared';
import { guideVideos } from '../../assets/art.ts';
import { prefersReducedMotion } from './NetCastAnimation.tsx';
import '../../styles/components/how-to-play.css';

export type GuideId = 'feeding' | 'crossing' | 'swim';

type Guide = { title: string; intro: string; steps: ReactNode[] };

const GUIDES: Record<GuideId, Guide> = {
  feeding: {
    title: 'How to feed your fish',
    intro: 'Feeding uses a picture from the Fish API.',
    steps: [
      <>Count the <strong>fish</strong> in the picture: that is your batch. The <strong>chests</strong> are food chests.</>,
      <>Read the question. It tells you how many pellets are in each chest; work out the answer in whole numbers.</>,
      <>Type your answer and press <strong>Submit Answer</strong>. There is no timer.</>,
      <>
        Right: every fish in the batch is fed and you get <strong>+{FEED_BONUS_COINS} coins</strong>. Wrong: <strong>−1 heart</strong>, you see the
        working, and you get a new question for the same fish.
      </>,
    ],
  },
  crossing: {
    title: 'How to cross the river',
    intro: 'Each level is one swim. Fish API pictures only come when you hit a danger, or when you skip the swim.',
    steps: [
      <>Swim to the end by steering yourself and the level is cleared: no picture, plus the level's coins and points.</>,
      <>When a picture opens, count <strong>all the fish</strong> and <strong>all the treasure chests</strong>.</>,
      <>Type both numbers and press <strong>Submit Answer</strong>. In timed mode, answer before the timer runs out.</>,
      <>
        Both right: <strong>chests × {CHEST_LOOT_COINS} coins</strong> and +{POINTS_PERFECT} points. One right: half the coins, +{POINTS_PARTIAL}{' '}
        points and <strong>−1 heart</strong>.
      </>,
      <>Both wrong, or out of time: <strong>−1 heart</strong> and a fresh picture. Mira the Scout can reveal the fish count once per region.</>,
    ],
  },
  swim: {
    title: 'How to swim the river',
    intro: 'Each level is one swim. Reach the end to clear it.',
    steps: [
      <>
        <strong>← →</strong> change lane · <strong>↑</strong> jump over logs · <strong>↓</strong> dive under branches. On a phone, use the buttons
        at the bottom.
      </>,
      <>Rocks, crocodiles and whirlpools: change lane to get past them.</>,
      <>
        Hit a danger and a <strong>Fish API picture</strong> opens: count the fish and chests right to escape, or lose <strong>1 heart</strong>.
      </>,
      <>Reach the end steering yourself and the level is cleared. Skip or Calm swim: you count one picture at the end instead.</>,
    ],
  },
};

const SEEN_KEY = 'rb_guides_seen';

function readSeen(): GuideId[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]');
    return Array.isArray(raw) ? (raw.filter((x) => x === 'feeding' || x === 'crossing' || x === 'swim') as GuideId[]) : [];
  } catch {
    return [];
  }
}

function markSeen(id: GuideId): void {
  try {
    const seen = readSeen();
    if (!seen.includes(id)) localStorage.setItem(SEEN_KEY, JSON.stringify([...seen, id]));
  } catch {
    // Storage blocked: the guide simply opens again next time.
  }
}

/** Open state for one guide. autoOpen: open it by itself if this browser has not seen it yet. */
export function useGuide(id: GuideId, autoOpen = true) {
  const [open, setOpen] = useState(() => autoOpen && !readSeen().includes(id));
  const show = useCallback(() => setOpen(true), []);
  const close = useCallback(() => {
    markSeen(id);
    setOpen(false);
  }, [id]);
  return { open, show, close };
}

/** The small "How to play" button that reopens a guide. */
export function HowToPlayButton({ onClick, className = '' }: { onClick: () => void; className?: string }) {
  return (
    <button type="button" className={`btn btn-chip howto__open ${className}`} onClick={onClick}>
      <span aria-hidden="true">?</span> How to play
    </button>
  );
}

export function HowToPlayDialog({ id, open, onClose, note }: { id: GuideId; open: boolean; onClose: () => void; note?: string }) {
  const ref = useRef<HTMLDialogElement | null>(null);
  const guide = GUIDES[id];
  const video = guideVideos[id];
  const [still] = useState(prefersReducedMotion);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="howto"
      aria-labelledby={`howto-${id}-title`}
      onCancel={(e) => {
        e.preventDefault(); // Escape: close through onClose, so the guide is marked as seen
        onClose();
      }}
    >
      <div className="howto__body">
        <p className="eyebrow howto__eyebrow">How to play</p>
        <h2 id={`howto-${id}-title`} className="howto__title">
          {guide.title}
        </h2>
        <p className="howto__intro">{guide.intro}</p>
        {open && video && (
          <video
            className="howto__video"
            src={video}
            muted
            loop
            playsInline
            autoPlay={!still}
            controls
            preload="metadata"
            aria-label={`Sample video: ${guide.title.toLowerCase()}`}
          />
        )}
        <ol className="howto__steps">
          {guide.steps.map((step, i) => (
            <li key={i}>{step}</li>
          ))}
        </ol>
        {note && <p className="howto__note">{note}</p>}
        <button type="button" className="btn btn-primary howto__close" onClick={onClose} autoFocus>
          Got it
        </button>
      </div>
    </dialog>
  );
}
