// River swim (1 Dec 2026): the runner between crossings. Shown full screen when the player sets off on a
// route and after each cleared crossing; when the explorer reaches the sunken wreck, onArrive runs and the
// page asks the server for the next counting crossing (so the server's timer only starts at the wreck).
// Rules v2.10 (3 Dec 2026): each level is ONE swim. onArrive says how it ended: 'swam' (the player steered
// the whole way: the level clears with no picture) or 'assisted' (Skip swim, Calm swim or reduced motion:
// one counting picture at the end instead, so nobody clears a level without playing it).
//
// The explorer, the boat, rocks, logs and branches are painted sprites (sprites.ts); the rest is drawn.
// LOOKS ONLY: hits slow the explorer down for a moment and nothing else. Coins, hearts, points and
// progress are decided by the server (danger checks, the end of the swim). Players can always skip the swim, or turn
// on "Calm swim" to let the explorer steer by themselves. With reduced motion there is no runner at all,
// just a short card and a Continue button.
//
// Controls: ← → (or A D) change lane, ↑ / W / Space jump over logs, ↓ / S dive under branches, Esc pauses.
// On touch screens: swipe, or use the buttons at the bottom.
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import type { CampaignDTO, CharacterId, HazardDTO, RegionId, WeatherKind } from '@riverbound/shared';
import { MAX_HEARTS, getRegion } from '@riverbound/shared';
import { scenes } from '../../assets/art.ts';
import { SWIM_COURSES, autoInput, createSwim, stepSwim, type ObstacleKind, type SwimInput, type SwimState } from '../../game/swim/engine.ts';
import { hazardFor } from '../../game/swim/hazards.ts';
import { createSwimRenderer, type SwimLook, type SwimRenderer } from '../../game/swim/draw.ts';
import { loadRiverPlate, loadRiverTextures, loadSwimSprites } from '../../game/swim/sprites.ts';
import { newActionKey } from '../../services/apiClient.ts';
import { crossingApi } from '../../services/gameApi.ts';
import { DangerCheck } from './DangerCheck.tsx';
import { HowToPlayButton, HowToPlayDialog, useGuide } from './HowToPlay.tsx';
import { prefersReducedMotion } from './NetCastAnimation.tsx';
import '../../styles/components/river-swim.css';

type Props = {
  regionId: RegionId;
  character: CharacterId;
  /** Which crossing the explorer is swimming to (1-based) and how many the region has. */
  leg: number;
  legs: number;
  weather?: WeatherKind | null;
  /** 'swam': steered the whole way themselves. 'assisted': skipped, Calm swim or reduced motion. */
  onArrive: (how: 'swam' | 'assisted') => void;
  /**
   * Danger checks (rules v2.6): when set, hitting a danger opens a Fish API counting picture from the
   * server (both right = escape, otherwise -1 heart). Only during an expedition.
   */
  danger?: DangerChecks;
};

export type DangerChecks = {
  campaignId: string;
  hearts: number;
  onCampaign: (c: CampaignDTO) => void;
  /** Out of hearts: the page goes to the expedition-failed screen. */
  onFailed: () => void;
};

type Phase = 'ready' | 'swim' | 'paused' | 'arrived' | 'hazard';



const CALM_KEY = 'riverbound.calmSwim';
/** The finish card waits for the player, but moves on by itself after this long. */
const ARRIVE_AUTO_MS = 6000;
const SWIPE_MIN = 28;

const LOOKS: Record<RegionId, Omit<SwimLook, 'backdrop' | 'rain' | 'hair' | 'lifeJacket'> & { art: keyof typeof scenes; tagline: string }> = {
  shallow_bend: { art: 'fishingRiverbank', waterFar: '#5cc4b8', waterNear: '#1e7f7a', bank: '#2f5f33', bankDark: '#1d3f2a', banks: 'jungle', fog: 0.1, boat: false, sunX: 0.42, grade: 'rgb(255 220 150 / 6%)', landmarks: 'jetty', tagline: 'Calm water, old jetty posts. Find the sunken boat.' },
  reed_marsh: { art: 'reedMarsh', waterFar: '#86b9a3', waterNear: '#2f6a5c', bank: '#4a6436', bankDark: '#2c4228', banks: 'reeds', fog: 0.55, boat: false, sunX: null, grade: 'rgb(120 170 150 / 10%)', landmarks: 'lanterns', tagline: 'Follow the lanterns through the fog.' },
  rapid_gorge: { art: 'crossingGorge', waterFar: '#7fd0d8', waterNear: '#1d6a7c', bank: '#4b4943', bankDark: '#2f2e2a', banks: 'rocks', fog: 0.15, boat: false, sunX: 0.46, grade: 'rgb(255 210 140 / 5%)', landmarks: 'bridge', tagline: 'White water under the rope bridge. Stay sharp.' },
  final_crossing: { art: 'finalEscape', waterFar: '#6cc3d0', waterNear: '#1a5f73', bank: '#2f5f3a', bankDark: '#1d3f2a', banks: 'jungle', fog: 0.1, boat: true, sunX: 0.72, grade: 'rgb(255 214 140 / 9%)', landmarks: 'dock', tagline: 'Row the crew home. The rescue dock is in sight.' },
};

const BEST_KEY = (regionId: RegionId) => `riverbound.swimBest.${regionId}`;
function readBest(regionId: RegionId): number | null {
  try {
    const v = Number(window.localStorage.getItem(BEST_KEY(regionId)));
    return Number.isFinite(v) && v > 0 ? v : null;
  } catch {
    return null;
  }
}
function saveBest(regionId: RegionId, seconds: number) {
  try {
    window.localStorage.setItem(BEST_KEY(regionId), seconds.toFixed(1));
  } catch {
    /* not remembered in private mode */
  }
}

function readCalm(): boolean {
  try {
    return window.localStorage.getItem(CALM_KEY) === '1';
  } catch {
    return false;
  }
}
function saveCalm(on: boolean) {
  try {
    window.localStorage.setItem(CALM_KEY, on ? '1' : '0');
  } catch {
    /* private mode: the setting just is not remembered */
  }
}

export function RiverSwim(props: Props) {
  const [still, setStill] = useState(prefersReducedMotion);
  return still ? <CalmCard {...props} onPlay={() => setStill(false)} /> : <SwimRunner {...props} />;
}

/**
 * Reduced motion: no runner, just the journey in words. The player can still choose the moving swim
 * (4 Dec 2026): Windows' "Animation effects: Off" turns reduced motion on for many people who never chose it.
 */
function CalmCard({ regionId, leg, legs, onArrive, onPlay }: Props & { onPlay: () => void }) {
  const region = getRegion(regionId);
  const button = useRef<HTMLButtonElement | null>(null);
  useEffect(() => button.current?.focus(), []);
  const boat = regionId === 'final_crossing';
  return (
    <div className="swim swim--card" role="dialog" aria-modal="true" aria-labelledby="swim-title">
      <div className="panel swim__card">
        <p className="eyebrow">{region.name}</p>
        <h2 id="swim-title" className="swim__card-title">
          {boat ? 'Row to the rescue dock.' : 'Swim to the far bank.'}
        </h2>
        <p className="swim__card-text">
          {legs > 1
            ? `Crossing ${leg} of ${legs} is waiting at a sunken boat. Count the fish and the treasure chests to go on.`
            : 'Dodge the dangers and reach the end to clear the level, or skip the swim and count the fish and treasure chests in one picture.'}
        </p>
        {/* The swim is part of the game, so it is the first choice; counting a picture is the calm way through. */}
        <div className="swim__card-actions">
          <button ref={button} type="button" className="btn btn-primary" onClick={onPlay}>
            {boat ? 'Play the row' : 'Play the swim'}
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => onArrive('assisted')}>
            Skip: count one picture
          </button>
        </div>
        <p className="swim__card-text swim__card-note">
          You see this card because reduce motion is on (in your device settings or the game&apos;s Settings). The swim
          moves on screen.
        </p>
      </div>
    </div>
  );
}

function SwimRunner({ regionId, character, leg, legs, weather, onArrive, danger }: Props) {
  const region = getRegion(regionId);
  const config = SWIM_COURSES[regionId];
  const boat = regionId === 'final_crossing';
  const rootRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef<SwimState | null>(null);
  const rendererRef = useRef<SwimRenderer | null>(null);
  const inputRef = useRef<SwimInput>({});
  const phaseRef = useRef<Phase>('ready');
  const calmRef = useRef(readCalm());
  const arrivedRef = useRef(false);
  // Rules v2.10: set once the player skips or lets Calm swim steer; the level then ends with a picture.
  const assistedRef = useRef(false);
  const [assisted, setAssisted] = useState(false);
  // The page's callback can change on every render; the frame loop must not restart because of it.
  const onArriveRef = useRef(onArrive);
  onArriveRef.current = onArrive;
  // Danger checks: the latest callbacks and the open one. Every hit opens a check (rules v2.7).
  const dangerRef = useRef(danger);
  dangerRef.current = danger;
  const [hazard, setHazard] = useState<{ hazard: HazardDTO; danger: string } | null>(null);
  const [hazardLoading, setHazardLoading] = useState<string | null>(null);

  const [phase, setPhaseState] = useState<Phase>('ready');
  const [count, setCount] = useState(3);
  // How to play (3 Dec 2026): opens by itself the first time; the countdown waits while it is open.
  const guide = useGuide('swim');
  const [calm, setCalm] = useState(calmRef.current);
  const [hud, setHud] = useState({ progress: 0, hits: 0, dodges: 0 });
  const [bump, setBump] = useState(0);
  const [announce, setAnnounce] = useState('');
  const [finishCard, setFinishCard] = useState<{ seconds: number; best: number | null; newBest: boolean } | null>(null);
  const startRef = useRef<number | null>(null);
  const autoRef = useRef<number | null>(null);
  const look = LOOKS[regionId];
  const metresLeft = Math.max(0, Math.round(config.length * (1 - hud.progress)));

  const setPhase = useCallback((p: Phase) => {
    phaseRef.current = p;
    setPhaseState(p);
  }, []);

  const finish = useCallback(() => {
    if (arrivedRef.current) return;
    arrivedRef.current = true;
    const st = stateRef.current;
    const seconds = st && startRef.current !== null ? st.time - startRef.current : 0;
    const best = readBest(regionId);
    const newBest = seconds > 0 && (best === null || seconds < best);
    if (newBest) saveBest(regionId, seconds);
    setFinishCard({ seconds, best, newBest });
    setPhase('arrived');
    setAnnounce(
      assistedRef.current
        ? `You reached the sunken boat in ${seconds.toFixed(1)} seconds. Count the fish and chests to clear the level.`
        : `You reached the end in ${seconds.toFixed(1)} seconds. Level cleared!`,
    );
    autoRef.current = window.setTimeout(() => onArriveRef.current(assistedRef.current ? 'assisted' : 'swam'), ARRIVE_AUTO_MS);
  }, [leg, legs, regionId, setPhase]);

  const goOn = useCallback(() => {
    if (autoRef.current !== null) window.clearTimeout(autoRef.current);
    autoRef.current = null;
    onArriveRef.current(assistedRef.current ? 'assisted' : 'swam');
  }, []);
  useEffect(() => () => {
    if (autoRef.current !== null) window.clearTimeout(autoRef.current);
  }, []);

  /** The swimmer hit a danger: pause and ask the server for a danger check (Fish API picture). */
  const openHazard = useCallback(
    (kind: ObstacleKind) => {
      const danger = hazardFor(kind).name; // e.g. "a crocodile": each danger class names itself
      const d = dangerRef.current;
      if (!d || phaseRef.current !== 'swim') return;
      setPhase('hazard');
      setHazardLoading(danger);
      crossingApi
        .startHazard(d.campaignId, newActionKey())
        .then((res) => {
          d.onCampaign(res.campaign);
          setHazard({ hazard: res.hazard, danger });
        })
        .catch((err: unknown) => {
          // No check this time (no pictures ready, connection lost): this hit only slows you down,
          // and the next hit asks again.
          if (phaseRef.current === 'hazard') setPhase('swim');
        })
        .finally(() => setHazardLoading(null));
    },
    [setPhase],
  );
  const openHazardRef = useRef(openHazard);
  openHazardRef.current = openHazard;

  const closeHazard = (failed: boolean) => {
    setHazard(null);
    if (failed) dangerRef.current?.onFailed();
    else setPhase('swim');
  };

  /** Rules v2.10: once the swim is skipped or Calm swim steers, the level ends with a counting picture. */
  const markAssisted = useCallback(() => {
    assistedRef.current = true;
    setAssisted(true);
  }, []);
  const markAssistedRef = useRef(markAssisted);
  markAssistedRef.current = markAssisted;

  const skip = useCallback(() => {
    assistedRef.current = true;
    if (arrivedRef.current) return;
    arrivedRef.current = true;
    onArriveRef.current('assisted');
  }, []);

  // Set up the river, the drawing and the frame loop.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const look = LOOKS[regionId];
    const backdrop = new Image();
    backdrop.src = scenes[look.art];
    const renderer = createSwimRenderer(canvas, {
      ...look,
      backdrop,
      rain: weather === 'storm' ? 'storm' : weather === 'rain' ? 'rain' : 'none',
      hair: character === 'female' ? 'long' : 'short',
      lifeJacket: regionId !== 'shallow_bend',
      sprites: loadSwimSprites(character),
      textures: loadRiverTextures(regionId),
      plate: loadRiverPlate(regionId),
    });
    rendererRef.current = renderer;
    const state = createSwim(config, (Date.now() & 0xffff) + leg * 7919);
    stateRef.current = state;

    let raf = 0;
    let last = performance.now();
    let hudAt = 0;
    const frame = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const st = stateRef.current;
      if (st) {
        if (phaseRef.current === 'swim') {
          if (startRef.current === null) startRef.current = st.time;
          const wanted = inputRef.current;
          inputRef.current = {};
          const input = calmRef.current ? { ...autoInput(st), ...wanted } : wanted;
          if (calmRef.current && !assistedRef.current) markAssistedRef.current();
          for (const e of stepSwim(st, config, dt, input)) {
            if (e.type === 'hit') {
              renderer.splash(true);
              setBump((b) => b + 1);
              openHazardRef.current(e.kind);
            } else if (e.type === 'jump' || e.type === 'dive') renderer.splash(false);
            else if (e.type === 'finish') finish();
          }
          if (now - hudAt > 100) {
            hudAt = now;
            setHud({ progress: st.distance / config.length, hits: st.hits, dodges: st.dodges });
          }
        } else if (phaseRef.current === 'ready' || phaseRef.current === 'arrived' || phaseRef.current === 'hazard') {
          st.time += dt; // keep the water and the arms moving gently while waiting
        }
        renderer.draw(st, config);
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    const onResize = () => renderer.resize();
    window.addEventListener('resize', onResize);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
    };
  }, [regionId, character, weather, config, leg, finish]);

  useEffect(() => rootRef.current?.focus(), []);

  // 3, 2, 1, swim!
  useEffect(() => {
    if (phase !== 'ready' || guide.open) return;
    if (count === 0) {
      setPhase('swim');
      return;
    }
    const id = window.setTimeout(() => setCount((c) => c - 1), 650);
    return () => window.clearTimeout(id);
  }, [phase, count, setPhase, guide.open]);

  // Keyboard.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const key = e.key;
      if (key === 'Escape' || key === 'p' || key === 'P') {
        e.preventDefault();
        if (phaseRef.current === 'swim') setPhase('paused');
        else if (phaseRef.current === 'paused') setPhase('swim');
        return;
      }
      if (phaseRef.current !== 'swim') return;
      const input: SwimInput = {};
      if (key === 'ArrowLeft' || key === 'a' || key === 'A') input.left = true;
      else if (key === 'ArrowRight' || key === 'd' || key === 'D') input.right = true;
      else if (key === 'ArrowUp' || key === 'w' || key === 'W' || key === ' ') input.up = true;
      else if (key === 'ArrowDown' || key === 's' || key === 'S') input.down = true;
      else return;
      e.preventDefault();
      inputRef.current = { ...inputRef.current, ...input };
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setPhase]);

  // Pause when the tab is hidden.
  useEffect(() => {
    const onHide = () => {
      if (document.hidden && phaseRef.current === 'swim') setPhase('paused');
    };
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, [setPhase]);

  // "Bump!" fades out by itself.
  useEffect(() => {
    if (bump === 0) return;
    setAnnounce('Bump! You slowed down for a moment.');
    const id = window.setTimeout(() => setAnnounce(''), 1200);
    return () => window.clearTimeout(id);
  }, [bump]);

  // Swipes on the river.
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const onPointerDown = (e: ReactPointerEvent) => {
    swipe.current = { x: e.clientX, y: e.clientY };
  };
  const onPointerUp = (e: ReactPointerEvent) => {
    const start = swipe.current;
    swipe.current = null;
    if (!start || phaseRef.current !== 'swim') return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_MIN) return;
    const input: SwimInput = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? { left: true } : { right: true }) : dy < 0 ? { up: true } : { down: true };
    inputRef.current = { ...inputRef.current, ...input };
  };
  const send = (input: SwimInput) => {
    if (phaseRef.current === 'swim') inputRef.current = { ...inputRef.current, ...input };
  };
  // Touch/mouse act on press (no delay); keyboard (Enter/Space on a focused button) acts on click.
  const pad = (input: SwimInput) => ({
    onPointerDown: (e: ReactPointerEvent) => {
      e.preventDefault();
      send(input);
    },
    onClick: (e: { detail: number }) => {
      if (e.detail === 0) send(input);
    },
  });

  const toggleCalm = () => {
    const next = !calm;
    calmRef.current = next;
    setCalm(next);
    saveCalm(next);
  };

  const pct = Math.round(hud.progress * 100);
  const jumpWord = boat ? 'Hop' : 'Jump';
  const diveWord = boat ? 'Duck' : 'Dive';

  return (
    <div ref={rootRef} className="swim" role="dialog" aria-modal="true" aria-labelledby="swim-title" tabIndex={-1}>
      <canvas ref={canvasRef} className="swim__canvas" aria-hidden="true" onPointerDown={onPointerDown} onPointerUp={onPointerUp} />

      <header className="swim__hud">
        <div className="swim__where">
          <p className="eyebrow swim__eyebrow">{region.name}</p>
          <h2 id="swim-title" className="swim__title">
            {legs > 1 ? `${boat ? 'Row' : 'Swim'} to crossing ${leg} of ${legs}` : `${boat ? 'Row' : 'Swim'} to the end`}
          </h2>
          <div className="swim__progress" role="progressbar" aria-label="Distance to the wreck" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
            <span className="swim__progress-fill" style={{ width: `${pct}%` }} />
            <span className="swim__progress-wreck" aria-hidden="true">
              ⚓
            </span>
          </div>
          <p className="swim__metres" aria-hidden="true">
            {metresLeft} m {legs > 1 ? 'to the wreck' : 'to the end'}
          </p>
        </div>
        <div className="swim__tools">
          <HowToPlayButton
            onClick={() => {
              if (phaseRef.current === 'swim') setPhase('paused'); // never lose ground while reading
              guide.show();
            }}
          />
          <p className="swim__stats">
            {danger && (
              <span className="swim__hearts" aria-label={`Hearts ${danger.hearts} of ${MAX_HEARTS}`}>
                {'♥'.repeat(danger.hearts)}
              </span>
            )}
            <span>Dodged {hud.dodges}</span>
            <span>Bumps {hud.hits}</span>
          </p>
          <label className="swim__calm">
            <input type="checkbox" checked={calm} onChange={toggleCalm} />
            Calm swim
          </label>
          <button type="button" className="btn btn-chip" onClick={() => setPhase(phase === 'paused' ? 'swim' : 'paused')} disabled={phase === 'ready' || phase === 'arrived' || phase === 'hazard'}>
            {phase === 'paused' ? 'Resume' : 'Pause'}
          </button>
          <button type="button" className="btn btn-chip" onClick={skip} disabled={phase === 'arrived' || phase === 'hazard'}>
            Skip swim
          </button>
        </div>
      </header>

      {phase === 'ready' && (
        <div className="swim__center" aria-hidden="true">
          <div className="swim__titlecard">
            <p className="eyebrow swim__eyebrow">
              {legs > 1 ? `${boat ? 'Row' : 'Swim'} · crossing ${leg} of ${legs}` : `${boat ? 'Row' : 'Swim'} · one stage`}
            </p>
            <p className="swim__region">{region.name}</p>
            <p className="swim__tagline">{look.tagline}</p>
          </div>
          <p className="swim__count">{count > 0 ? count : boat ? 'Row!' : 'Swim!'}</p>
          <p className="swim__help">
            ← → change lane · ↑ {jumpWord.toLowerCase()} over logs · ↓ {diveWord.toLowerCase()} under branches
            {danger ? ' · hit a danger and you must count to escape · reach the end to clear the level' : ''}
          </p>
        </div>
      )}
      {phase === 'paused' && (
        <div className="swim__center">
          <div className="panel swim__card">
            <h3 className="swim__card-title">Paused</h3>
            <p className="swim__card-text">
              {danger
                ? 'Hitting a danger opens a danger check: count the fish and chests right to escape, or lose a heart.'
                : 'Hits only slow you down. Hearts and coins are decided at the crossing.'}
            </p>
            <div className="swim__card-actions">
              <button type="button" className="btn btn-primary" onClick={() => setPhase('swim')} autoFocus>
                Resume
              </button>
              <button type="button" className="btn btn-secondary" onClick={skip}>
                {legs > 1 ? 'Skip to the wreck' : 'Skip (count a picture instead)'}
              </button>
            </div>
          </div>
        </div>
      )}
      {phase === 'arrived' && finishCard && (
        <div className="swim__center">
          <div className="swim__finish" role="status">
            <p className="swim__arrived">{assisted || legs > 1 ? 'Sunken boat reached!' : 'You made it across!'}</p>
            <dl className="swim__results">
              <div>
                <dt>Time</dt>
                <dd>{finishCard.seconds.toFixed(1)} s</dd>
              </div>
              <div>
                <dt>Dodged</dt>
                <dd>{hud.dodges}</dd>
              </div>
              <div>
                <dt>Bumps</dt>
                <dd>{hud.hits}</dd>
              </div>
              <div>
                <dt>Best here</dt>
                <dd>{finishCard.newBest ? 'New best!' : finishCard.best ? `${finishCard.best.toFixed(1)} s` : '—'}</dd>
              </div>
            </dl>
            <button type="button" className="btn btn-primary" onClick={goOn} autoFocus>
              {assisted || legs > 1 ? 'Count the treasure →' : 'Claim the level →'}
            </button>
          </div>
        </div>
      )}
      {phase === 'hazard' && hazardLoading && !hazard && (
        <div className="swim__center">
          <p className="swim__arrived" role="status">
            You hit {hazardLoading}!
          </p>
        </div>
      )}
      <HowToPlayDialog id="swim" open={guide.open} onClose={guide.close} />
      {phase === 'hazard' && hazard && danger && (
        <DangerCheck
          key={hazard.hazard.id}
          hazard={hazard.hazard}
          danger={hazard.danger}
          hearts={danger.hearts}
          onResult={(res) => danger.onCampaign(res.campaign)}
          onDone={closeHazard}
          onBroken={() => closeHazard(false)}
        />
      )}
      {bump > 0 && phase === 'swim' && (
        <p key={bump} className="swim__bump" aria-hidden="true">
          Bump!
        </p>
      )}

      <div className="swim__pad" aria-label="Swim controls">
        <button type="button" className="swim__pad-btn" {...pad({ left: true })} aria-label="Move left">
          ←
        </button>
        <button type="button" className="swim__pad-btn" {...pad({ up: true })} aria-label={jumpWord}>
          ↑ <span>{jumpWord}</span>
        </button>
        <button type="button" className="swim__pad-btn" {...pad({ down: true })} aria-label={diveWord}>
          ↓ <span>{diveWord}</span>
        </button>
        <button type="button" className="swim__pad-btn" {...pad({ right: true })} aria-label="Move right">
          →
        </button>
      </div>

      <p className="visually-hidden" aria-live="polite">
        {announce}
      </p>
    </div>
  );
}
