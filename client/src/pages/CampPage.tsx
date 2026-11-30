// Page 09: Camp Dashboard (Figma node 18:528).
// HUD, the clickable camp painting and the camp navigation.
// 17 Nov 2026: the places IN the painting are the buttons (the labelled chips were removed at the
// author's request). Click the merchant's stall for the Shop, the dock to fish, the campfire to rest, …
// Each place glows and shows its name on hover or keyboard focus, has a small pulsing marker, and is a
// real link/button, so it works with the keyboard and screen readers. The painting is animated
// (campfire, lanterns, wind, ripples) but does not drift, so the places stay lined up.
// Drag to look around (17 Nov 2026): the camp is a bit bigger than the screen; hold and drag (mouse or
// finger) to pan it, with a short glide after letting go. The painting and the clickable places move
// together, a drag never counts as a click, and tabbing to a place slides it into the middle.
// Walk to the place (17 Nov 2026): clicking a place makes the explorer step out of the tent and walk
// there first, then the page opens (see CampWalker). Click again or press Escape to skip.
// The Campfire gives a free rest (POST /api/campaigns/:id/camp/rest) that refills hearts to 3.
import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type RefObject } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { MAX_HEARTS, campNameFor, type CampaignDTO } from '@riverbound/shared';
import { CampWalker, type CampWalkerHandle } from '../components/game/CampWalker.tsx';
import { GameLayout } from '../components/game/GameLayout.tsx';
import { useSound } from '../hooks/SoundContext.tsx';
import { useToast } from '../hooks/useToast.ts';
import { campApi } from '../services/gameApi.ts';
import { paths } from '../routes/paths.ts';
import '../styles/pages/camp.css';

// Clickable areas of the camp painting, in % of the painting (1440 x 900). They sit inside a frame
// that covers the screen exactly like the painting does, so they stay on the right objects at any size.
type Place = { key: string; label: string; hint: string; left: number; top: number; width: number; height: number };
const PLACES: (Place & { to: ((id: string) => string) | null })[] = [
  { key: 'companions', label: 'Companion Camp', hint: 'Your crew', left: 4, top: 9, width: 31, height: 25, to: paths.team },
  { key: 'rack', label: 'Equipment Rack', hint: 'Your gear', left: 19, top: 34, width: 14, height: 24, to: paths.equipment },
  { key: 'merchant', label: 'Merchant', hint: 'Shop & sell', left: 55.5, top: 9, width: 17.5, height: 30, to: paths.shop },
  { key: 'map', label: 'Map Table', hint: 'River map', left: 66.5, top: 39.5, width: 19, height: 19, to: paths.map },
  { key: 'campfire', label: 'Campfire', hint: 'Free rest', left: 42.5, top: 42, width: 11, height: 12, to: null },
  { key: 'dock', label: 'Dock', hint: 'Catch fish', left: 15, top: 61, width: 20, height: 25, to: paths.fishing },
  { key: 'pen', label: 'Fish Pen', hint: 'Prepare & feed', left: 65.5, top: 71, width: 21, height: 25, to: paths.feeding },
];

/** How much bigger than the screen the camp is, so there is room to drag. Phones are already narrow. */
const zoomFor = (width: number) => (width > 700 ? 1.3 : 1);
const PAINTING_RATIO = 1.6; // 1440 / 900

function prefersStill(): boolean {
  return document.documentElement.hasAttribute('data-reduced-motion') || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
}

/**
 * Drag-to-pan for the camp. The pan offset and zoom are CSS variables on the page, used by both the
 * animated painting and the clickable places, so they always move together. Looks and movement only.
 */
function useCampPan(mapRef: RefObject<HTMLElement | null>, onFirstDrag: () => void) {
  useEffect(() => {
    const map = mapRef.current;
    const scene = map?.closest<HTMLElement>('.scene');
    const surface = scene?.querySelector<HTMLElement>('.camp-pan');
    if (!map || !scene || !surface) return;

    const pan = { x: 0, y: 0 };
    let zoom = zoomFor(scene.clientWidth);
    let raf = 0;

    const apply = () => {
      const vw = scene.clientWidth;
      const vh = scene.clientHeight;
      const w = Math.max(vw, vh * PAINTING_RATIO);
      const h = Math.max(vh, vw / PAINTING_RATIO);
      const maxX = Math.max(0, (zoom * w - vw) / 2);
      const maxY = Math.max(0, (zoom * h - vh) / 2);
      pan.x = Math.min(maxX, Math.max(-maxX, pan.x));
      pan.y = Math.min(maxY, Math.max(-maxY, pan.y));
      scene.style.setProperty('--pan-x', `${pan.x.toFixed(1)}px`);
      scene.style.setProperty('--pan-y', `${pan.y.toFixed(1)}px`);
      scene.style.setProperty('--zoom', String(zoom));
    };
    const onResize = () => {
      zoom = zoomFor(scene.clientWidth);
      apply();
    };
    apply();

    let drag: { sx: number; sy: number; px: number; py: number } | null = null;
    let moved = false;
    let swallowClick = false;
    let last = { x: 0, y: 0, t: 0 };
    let vel = { x: 0, y: 0 };

    const onDown = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      cancelAnimationFrame(raf);
      drag = { sx: e.clientX, sy: e.clientY, px: pan.x, py: pan.y };
      moved = false;
      last = { x: e.clientX, y: e.clientY, t: performance.now() };
      vel = { x: 0, y: 0 };
    };
    const onMove = (e: PointerEvent) => {
      if (!drag) return;
      const dx = e.clientX - drag.sx;
      const dy = e.clientY - drag.sy;
      if (!moved) {
        if (Math.hypot(dx, dy) < 6) return; // small wobble = still a click
        moved = true;
        scene.classList.add('camp--dragging');
        onFirstDrag();
      }
      pan.x = drag.px + dx;
      pan.y = drag.py + dy;
      apply();
      const now = performance.now();
      const dt = Math.max(1, now - last.t);
      vel = { x: (e.clientX - last.x) / dt, y: (e.clientY - last.y) / dt };
      last = { x: e.clientX, y: e.clientY, t: now };
    };
    const glide = () => {
      const v = { ...vel };
      const step = () => {
        v.x *= 0.92;
        v.y *= 0.92;
        if (Math.hypot(v.x, v.y) < 0.02) return;
        pan.x += v.x * 16;
        pan.y += v.y * 16;
        apply();
        raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    };
    const onUp = () => {
      if (!drag) return;
      drag = null;
      scene.classList.remove('camp--dragging');
      if (moved) {
        swallowClick = true; // the click that follows a drag must not open a place
        window.setTimeout(() => (swallowClick = false), 0);
        if (!prefersStill()) glide();
      }
    };
    const onClick = (e: MouseEvent) => {
      if (!swallowClick) return;
      e.preventDefault();
      e.stopPropagation();
      swallowClick = false;
    };
    // Keyboard: tabbing to a place slides the camp so that place is in the middle.
    const onFocus = (e: FocusEvent) => {
      const place = (e.target as HTMLElement).closest('.camp-map__place');
      if (!place) return;
      const r = place.getBoundingClientRect();
      const s = scene.getBoundingClientRect();
      pan.x += s.left + s.width / 2 - (r.left + r.width / 2);
      pan.y += s.top + s.height / 2 - (r.top + r.height / 2);
      scene.classList.add('camp--easing');
      apply();
      window.setTimeout(() => scene.classList.remove('camp--easing'), 350);
    };

    surface.addEventListener('pointerdown', onDown);
    map.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    scene.addEventListener('click', onClick, true);
    map.addEventListener('focusin', onFocus);
    window.addEventListener('resize', onResize);
    return () => {
      cancelAnimationFrame(raf);
      surface.removeEventListener('pointerdown', onDown);
      map.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      scene.removeEventListener('click', onClick, true);
      map.removeEventListener('focusin', onFocus);
      window.removeEventListener('resize', onResize);
      for (const name of ['--pan-x', '--pan-y', '--zoom']) scene.style.removeProperty(name);
    };
  }, [mapRef, onFirstDrag]);
}

export function CampPage() {
  return (
    <GameLayout scene="campHub" animated="camp" className="camp">
      {(campaign, setCampaign) => <CampContent campaign={campaign} setCampaign={setCampaign} />}
    </GameLayout>
  );
}

function CampContent({ campaign: c, setCampaign }: { campaign: CampaignDTO; setCampaign: (c: CampaignDTO) => void }) {
  const { toast, show } = useToast();
  const { play } = useSound();
  const [resting, setResting] = useState(false);
  const mapRef = useRef<HTMLElement | null>(null);
  const [dragged, setDragged] = useState(false);
  const markDragged = useRef(() => setDragged(true)).current;
  useCampPan(mapRef, markDragged);
  const navigate = useNavigate();
  const walker = useRef<CampWalkerHandle | null>(null);
  const [walkingTo, setWalkingTo] = useState<string | null>(null);

  // Escape skips the walk.
  useEffect(() => {
    if (!walkingTo) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') walker.current?.skip();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [walkingTo]);

  /** Walks the explorer to a place, then runs `then`. Opens at once with reduced motion or if a walk is already on. */
  const walkThen = async (placeKey: string, then: () => void) => {
    const w = walker.current;
    if (!w || prefersStill()) return then();
    if (w.isWalking()) return w.skip();
    setWalkingTo(placeKey);
    await w.walkTo(placeKey);
    setWalkingTo(null);
    then();
  };

  const openPlace = (e: ReactMouseEvent<HTMLAnchorElement>, placeKey: string, to: string) => {
    // Ctrl/Cmd/Shift/middle click keep the browser's normal behaviour (new tab, new window).
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    void walkThen(placeKey, () => navigate(to));
  };

  const rest = async () => {
    if (c.hearts >= MAX_HEARTS) {
      show(`Fully rested. Hearts ${MAX_HEARTS} / ${MAX_HEARTS}.`);
      return;
    }
    setResting(true);
    try {
      const { campaign } = await campApi.rest(c.id);
      setCampaign(campaign);
      play('button');
      show(`You rest by the fire. Hearts restored to ${campaign.hearts} / ${MAX_HEARTS}.`);
    } catch (error) {
      show(error instanceof Error ? error.message : 'Could not rest right now.', 'error');
    } finally {
      setResting(false);
    }
  };

  return (
    <>
      <main className="camp__panels">
        <h1 className="visually-hidden">{campNameFor(c.regionsCleared.length)}</h1>
      </main>

      <CampBanner campaign={c} />

      {/* Drag surface: hold and drag anywhere on the painting to look around. */}
      <div className="camp-pan" aria-hidden="true" />

      <nav className="camp-map" aria-label="Camp places" ref={mapRef}>
        <div className="camp-map__frame">
          {PLACES.map((place) => {
            const style = { left: `${place.left}%`, top: `${place.top}%`, width: `${place.width}%`, height: `${place.height}%` };
            const inner = (
              <>
                <span className="camp-map__marker" aria-hidden="true" />
                <span className="camp-map__label">
                  <strong>{place.key === 'campfire' && resting ? 'Resting…' : place.label}</strong>
                  <span className="camp-map__hint"> · {place.hint}</span>
                </span>
              </>
            );
            if (place.to === null) {
              return (
                <button
                key={place.key}
                type="button"
                className={`camp-map__place${walkingTo === place.key ? ' camp-map__place--target' : ''}`}
                style={style}
                data-label={place.top < 20 ? 'below' : undefined}
                draggable={false}
                onClick={() => void walkThen('campfire', () => void rest())}
                disabled={resting}
              >
                  {inner}
                </button>
              );
            }
            const href = place.to(c.id);
            return (
              <Link
                key={place.key}
                to={href}
                className={`camp-map__place${walkingTo === place.key ? ' camp-map__place--target' : ''}`}
                style={style}
                data-label={place.top < 20 ? 'below' : undefined}
                draggable={false}
                onClick={(e) => openPlace(e, place.key, href)}
              >
                {inner}
              </Link>
            );
          })}
          <CampWalker ref={walker} character={c.character} />
        </div>
      </nav>

      <p className={`camp__drag-hint${dragged ? ' camp__drag-hint--hidden' : ''}`} aria-hidden="true">
        <span aria-hidden="true">✥</span> Drag to look around the camp
      </p>

      {toast && (
        <p className={`toast${toast.kind === 'error' ? ' toast--error' : ''}`} role="status">
          {toast.text}
        </p>
      )}
    </>
  );
}

/** A message when the save is in the middle of something (feeding batch, failed expedition, finished). */
function CampBanner({ campaign: c }: { campaign: CampaignDTO }) {
  if (c.activeFeedingBatchId) {
    return (
      <p className="camp__banner" role="status">
        A feeding batch is waiting for you.{' '}
        <Link to={paths.feedingBatch(c.id, c.activeFeedingBatchId)}>Resume feeding</Link>
      </p>
    );
  }
  if (c.state === 'failed') {
    return (
      <p className="camp__banner" role="status">
        The current pushed you back. <Link to={paths.failed(c.id)}>Return to camp</Link>
      </p>
    );
  }
  if (c.state === 'completed') {
    return (
      <p className="camp__banner" role="status">
        Your crew escaped together. <Link to={paths.complete(c.id)}>View your journey</Link>
      </p>
    );
  }
  if (c.state === 'abandoned') {
    return (
      <p className="camp__banner" role="status">
        This journey was abandoned and is read-only. <Link to={paths.campaigns}>Back to your journal</Link>
      </p>
    );
  }
  return null;
}
