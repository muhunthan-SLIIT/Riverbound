// Animated painting behind a page. Looks only. Used by Splash, Welcome, Sign In / Register (river
// painting), the expedition journal and camp pages (camp painting) and the Fishing page (riverbank painting). Each painting has its own setup below:
// which plant areas sway in the wind, where the water glints, where the light comes from, and for
// the camp: the campfire (flicker, embers, smoke), lanterns and ripples around the posts in the water.
// Layers, back to front:
//   1. the painting, slowly drifting and zooming (a "Ken Burns" camera move), with the jungle
//      swaying in the wind: copies of the plant areas (feathered masks) bend from their roots,
//      ground plants from the bottom, hanging vines from the top. The explorer, boat and river stay still.
//   2. sun rays from the top right, gently swaying and pulsing
//   3. two layers of mist drifting through the gorge
//   4. glints of light on the river; on the camp painting the river also flows (17 Nov 2026): the
//      painted water is gently warped by moving ripples, with light streaks drifting downstream
//   5. (above the dark layer) fireflies floating and blinking, and a few leaves falling
// Story intro (2 Dec 2026): the three story paintings (raft accident, reed marsh, the trader) use the same
// layers, with their own water masks, lantern glows and ripples around the things floating in the river.
// Everything uses only transform and opacity, so it stays smooth. With "reduced motion"
// (system setting or the game's Settings) nothing moves: the scene is shown still.
import type { CSSProperties } from 'react';
import type { ReactNode } from 'react';
import { scenes } from '../assets/art.ts';
import '../styles/components/river-scene.css';

/** Small fixed pseudo-random numbers, so the fireflies look scattered but are the same every visit. */
function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

const rnd = seeded(7);
const FIREFLIES = Array.from({ length: 22 }, () => ({
  x: 4 + rnd() * 92, // % across the screen
  y: 30 + rnd() * 66, // % down (mostly the lower, darker jungle)
  dx: (rnd() - 0.5) * 120, // px it wanders
  dy: (rnd() - 0.5) * 90,
  size: 3 + rnd() * 4,
  drift: 9 + rnd() * 10, // seconds per wander
  blink: 2.5 + rnd() * 3.5, // seconds per glow
  delay: -rnd() * 12,
}));

const LEAVES = Array.from({ length: 7 }, () => ({
  x: 5 + rnd() * 90,
  size: 14 + rnd() * 12,
  fall: 14 + rnd() * 12, // seconds to fall
  sway: 2.5 + rnd() * 2,
  delay: -rnd() * 26,
  hue: rnd() > 0.5 ? 'var(--color-emerald)' : 'var(--color-gold)',
}));

type Vars = CSSProperties & Record<`--${string}`, string>;

/** One plant area that sways: a soft mask (painting %), the point it bends from, and how much. */
type Wind = { mask: string; origin: string; amount: number; time: number; delay: number };
type Box = { left: number; top: number; width: number; height: number };
type SceneSetup = {
  art: keyof typeof scenes;
  /** Which part of the painting stays in view on narrow screens (0 = left edge, 0.5 = centre, 1 = right). */
  anchorX: number;
  wind: Wind[];
  glints: Box[];
  rays: Box & { angle: number; focus: string };
  mist: boolean;
  /** Painting with a flowing river: masks the water and moves ripples and light over it. */
  river?: RiverName;
  extras?: ReactNode;
  /** Daylight scenes skip the fireflies. */
  noFireflies?: boolean;
};

const ellipse = (w: number, h: number, x: number, y: number, solid = 45) =>
  `radial-gradient(ellipse ${w}% ${h}% at ${x}% ${y}%, #000 ${solid}%, transparent 100%)`;

/** Campfire, lanterns and post ripples for the camp painting (positions in painting %). */
const EMBERS = Array.from({ length: 12 }, (_, i) => ({
  x: -14 + ((i * 37) % 28),
  rise: 70 + ((i * 53) % 60),
  drift: -16 + ((i * 29) % 32),
  time: 2.2 + ((i * 7) % 10) / 5,
  delay: -((i * 0.37) % 3),
}));

function CampExtras() {
  return (
    <>
      {/* campfire: warm light, flickering flame glow, rising embers and smoke */}
      <div className="rscene__light rscene__light--fire" style={{ left: '49%', top: '48%' }} />
      <div className="rscene__flame" style={{ left: '49%', top: '47%' }} />
      <div className="rscene__embers" style={{ left: '49%', top: '46%' }}>
        {EMBERS.map((e, i) => (
          <span
            key={i}
            style={
              {
                '--x': `${e.x}px`,
                '--rise': `${e.rise}px`,
                '--drift': `${e.drift}px`,
                '--t': `${e.time.toFixed(1)}s`,
                '--d': `${e.delay.toFixed(2)}s`,
              } as Vars
            }
          />
        ))}
      </div>
      <div className="rscene__smoke" style={{ left: '49%', top: '43%' }}>
        <span />
        <span />
        <span />
      </div>
      {/* lanterns by the fire and on the merchant stall */}
      <div className="rscene__light rscene__light--lantern" style={{ left: '54%', top: '47.5%' }} />
      <div className="rscene__light rscene__light--lantern rscene__light--slow" style={{ left: '57.6%', top: '21.5%' }} />
      {/* ripples around the dock posts and the fish pen */}
      {[
        [16.6, 76],
        [25, 82],
        [29.5, 84.5],
        [34, 75],
        [67.5, 79],
        [85, 77],
        [78, 92],
      ].map(([x, y], i) => (
        <span key={i} className="rscene__ripple" style={{ left: `${x}%`, top: `${y}%`, '--d': `${(-i * 0.7).toFixed(1)}s` } as Vars} />
      ))}
    </>
  );
}

/**
 * The river flowing (camp painting). A water mask made from the painting keeps everything on the
 * river (not the dock, posts or fish-pen fence). Inside it:
 *   - a copy of the painting warped by slowly changing ripples (SVG turbulence + displacement), so the
 *     painted water itself shimmers and moves like real water;
 *   - broad light/shade swells and two layers of light streaks sliding downstream (left to right,
 *     along the shore) at different speeds. These move with transform only.
 */
function FlowingRiver({ art, river }: { art: string; river: RiverName }) {
  return (
    <>
      <svg className="rscene__river-defs" width="0" height="0" aria-hidden="true" focusable="false">
        <filter id="rscene-river-warp" x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
          <feTurbulence type="fractalNoise" baseFrequency="0.012 0.06" numOctaves={2} seed={4} result="ripples">
            <animate attributeName="baseFrequency" dur="14s" values="0.012 0.06;0.014 0.07;0.012 0.06" repeatCount="indefinite" />
          </feTurbulence>
          <feDisplacementMap in="SourceGraphic" in2="ripples" scale={9} xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </svg>
      <div className={`rscene__river rscene__river--${river}`}>
        <img className="rscene__river-warp" src={art} alt="" decoding="async" />
        <div className="rscene__river-flow">
          <span className="rscene__river-swell" />
          <span className="rscene__river-streaks rscene__river-streaks--a" />
          <span className="rscene__river-streaks rscene__river-streaks--b" />
        </div>
      </div>
    </>
  );
}

type RiverName = 'camp' | 'fishing' | 'fishnet' | 'accident' | 'marsh' | 'trader';

/** Ripples at painting positions (%), each starting at a different moment. */
function Ripples({ at, step = 0.8 }: { at: [number, number][]; step?: number }) {
  return (
    <>
      {at.map(([x, y], i) => (
        <span key={i} className="rscene__ripple" style={{ left: `${x}%`, top: `${y}%`, '--d': `${(-i * step).toFixed(1)}s` } as Vars} />
      ))}
    </>
  );
}

/** Lantern glows at painting positions (%); every second one pulses more slowly. */
function Lanterns({ at }: { at: [number, number][] }) {
  return (
    <>
      {at.map(([x, y], i) => (
        <div key={i} className={`rscene__light rscene__light--lantern${i % 2 ? ' rscene__light--slow' : ''}`} style={{ left: `${x}%`, top: `${y}%` }} />
      ))}
    </>
  );
}

/** Ripples around the dock posts and where the explorer's hands touch the water (fishing painting). */
function FishingExtras() {
  return (
    <>
      {[
        [41, 64.5],
        [55.7, 67.8],
        [42.2, 48.6],
        [63, 84],
        [57.5, 87.5],
      ].map(([x, y], i) => (
        <span key={i} className="rscene__ripple" style={{ left: `${x}%`, top: `${y}%`, '--d': `${(-i * 0.9).toFixed(1)}s` } as Vars} />
      ))}
    </>
  );
}

export type SceneName = 'river' | 'camp' | 'fishing' | 'fishingAlex' | 'fishingFinn' | 'accident' | 'marsh' | 'trader';

/**
 * Fishing painting with the chosen explorer (2 Dec 2026): dock in the middle, the explorer crouching on
 * the rocks at the right holding the hand net. Alex's and Finn's paintings share the same scenery, so
 * one setup fits both. Nothing moves over the explorer or the net: the fishing videos (FishingClips)
 * start and end on exactly this pose.
 */
function fishingWithExplorer(art: 'fishingAlex' | 'fishingFinn'): SceneSetup {
  return {
    art,
    anchorX: 0.72, // narrow screens keep the explorer and the net in view (must match .fishclip__video)
    wind: [
      { mask: ellipse(12, 18, 9, 8, 40), origin: '9% 0%', amount: 1.5, time: 5.6, delay: 0 }, // vines and leaves, top left
      { mask: ellipse(14, 14, 88, 6, 40), origin: '88% 0%', amount: 1.2, time: 6.4, delay: -1.4 }, // canopy, top right
      { mask: ellipse(10, 14, 8, 32, 40), origin: '5% 55%', amount: 1.2, time: 5, delay: -2.2 }, // ferns, left bank
      { mask: ellipse(12, 8, 42, 26, 40), origin: '42% 40%', amount: 0.6, time: 6.8, delay: -3 }, // far jungle
      { mask: ellipse(6, 16, 95, 34, 40), origin: '100% 58%', amount: 1.4, time: 4.8, delay: -0.7 }, // big ferns, right edge
      { mask: ellipse(10, 14, 6, 90, 40), origin: '2% 100%', amount: 1.8, time: 4.4, delay: -1.9 }, // big leaves, bottom left
      { mask: ellipse(6, 10, 94, 90, 40), origin: '100% 100%', amount: 1.3, time: 5.3, delay: -2.8 }, // ferns, bottom right
    ],
    glints: [{ left: 4, top: 60, width: 44, height: 30 }],
    rays: { left: 18, top: -40, width: 56, height: 130, angle: 100, focus: '45% 8%' },
    mist: true,
    river: 'fishnet',
    extras: (
      <Ripples
        at={[
          [41, 63.5],
          [55.5, 65],
          [20, 58],
          [51, 75],
        ]}
        step={0.9}
      />
    ),
  };
}

const SCENES: Record<SceneName, SceneSetup> = {
  // The river painting: explorer and canoe on the right. Only the jungle moves, never the explorer.
  river: {
    art: 'welcomeRiver',
    anchorX: 0.7,
    wind: [
      { mask: ellipse(26, 30, 34, 14), origin: '34% 0%', amount: 1.6, time: 5.5, delay: 0 }, // hanging vines (swing from the top)
      { mask: ellipse(22, 16, 86, 6, 40), origin: '86% 0%', amount: 1.3, time: 6.5, delay: -1.7 }, // canopy, top right
      { mask: ellipse(11, 13, 50, 50, 40), origin: '50% 62%', amount: 0.9, time: 4.8, delay: -0.6 }, // island palms
      { mask: ellipse(30, 30, 20, 86), origin: '20% 100%', amount: 1.4, time: 5, delay: -2.4 }, // ferns, bottom left
      { mask: ellipse(12, 11, 55, 93, 40), origin: '55% 100%', amount: 1.8, time: 4.4, delay: -3.1 }, // ferns, front
      { mask: ellipse(7, 26, 97, 42, 50), origin: '100% 70%', amount: 1.5, time: 5.8, delay: -4 }, // palm leaves, right edge
    ],
    glints: [{ left: 46, top: 60, width: 26, height: 22 }],
    rays: { left: 42, top: -30, width: 70, height: 150, angle: 112, focus: '80% 20%' },
    mist: true,
  },
  // The camp painting: campfire in the middle, tents, merchant stall, dock and fish pen on the river.
  camp: {
    art: 'campHub',
    anchorX: 0.5,
    wind: [
      { mask: ellipse(16, 24, 90, 26), origin: '96% 60%', amount: 1.4, time: 5.4, delay: 0 }, // big palms, right
      { mask: ellipse(14, 20, 8, 44), origin: '4% 70%', amount: 1.3, time: 4.9, delay: -1.2 }, // ferns, left
      { mask: ellipse(10, 18, 6, 82, 40), origin: '0% 100%', amount: 1.6, time: 5.2, delay: -2.6 }, // palm, bottom left
      { mask: ellipse(30, 12, 50, 4, 40), origin: '50% 0%', amount: 0.9, time: 6.4, delay: -3.3 }, // canopy, top
      { mask: ellipse(8, 9, 48, 72, 40), origin: '48% 80%', amount: 1.5, time: 4.2, delay: -0.8 }, // bush in front of the camp
      { mask: ellipse(10, 14, 88, 62, 40), origin: '90% 75%', amount: 1.2, time: 5, delay: -1.9 }, // plants, lower right
    ],
    glints: [
      { left: 0, top: 62, width: 26, height: 34 },
      { left: 56, top: 82, width: 40, height: 18 },
    ],
    rays: { left: 18, top: -40, width: 60, height: 130, angle: 100, focus: '55% 25%' },
    mist: false,
    river: 'camp',
    extras: <CampExtras />,
  },
  // The fishing painting: the explorer crouching on the rocks at the right, hands in the water, a small
  // dock in the middle and the river running towards the viewer. The explorer never moves (the net
  // animation is lined up with her hands), so no plant area covers her.
  fishing: {
    art: 'fishingRiverbank',
    anchorX: 0.5,
    wind: [
      { mask: ellipse(10, 16, 14, 10, 40), origin: '14% 0%', amount: 1.5, time: 5.6, delay: 0 }, // hanging vines, top left
      { mask: ellipse(16, 13, 88, 6, 40), origin: '88% 0%', amount: 1.1, time: 6.4, delay: -1.4 }, // canopy, top right
      { mask: ellipse(13, 16, 12, 34, 40), origin: '10% 55%', amount: 1.2, time: 5, delay: -2.2 }, // ferns, left bank
      { mask: ellipse(14, 9, 50, 30, 40), origin: '50% 45%', amount: 0.6, time: 6.8, delay: -3 }, // far jungle
      { mask: ellipse(7, 18, 95, 40, 40), origin: '100% 62%', amount: 1.4, time: 4.8, delay: -0.7 }, // ferns, right edge
      { mask: ellipse(11, 15, 7, 90, 40), origin: '4% 100%', amount: 1.8, time: 4.4, delay: -1.9 }, // big leaves, bottom left
      { mask: ellipse(8, 12, 95, 90, 40), origin: '100% 100%', amount: 1.5, time: 5.3, delay: -2.8 }, // ferns, bottom right
    ],
    glints: [{ left: 28, top: 57, width: 20, height: 16 }],
    rays: { left: 16, top: -40, width: 52, height: 130, angle: 96, focus: '42% 18%' },
    mist: true,
    river: 'fishing',
    extras: <FishingExtras />,
  },
  fishingAlex: fishingWithExplorer('fishingAlex'),
  fishingFinn: fishingWithExplorer('fishingFinn'),
  // Story panel 1: the raft tips in the rapids. Crew on the left bank and on the rocks at the right
  // stay still; the white water rushes, and the bags bob in rings of ripples.
  accident: {
    art: 'riverAccident',
    anchorX: 0.6,
    wind: [
      { mask: ellipse(12, 20, 10, 10, 40), origin: '10% 0%', amount: 1.6, time: 5.4, delay: 0 }, // hanging vines, top left
      { mask: ellipse(14, 14, 90, 8, 40), origin: '90% 0%', amount: 1.3, time: 6.2, delay: -1.5 }, // canopy and vines, top right
      { mask: ellipse(10, 12, 74, 28, 40), origin: '74% 45%', amount: 0.8, time: 5.8, delay: -2.6 }, // palms, right
      { mask: ellipse(12, 16, 6, 84, 40), origin: '0% 100%', amount: 1.7, time: 4.6, delay: -0.9 }, // big leaves, bottom left
      { mask: ellipse(10, 9, 36, 94, 40), origin: '36% 100%', amount: 1.5, time: 4.2, delay: -3.2 }, // ferns, bottom
    ],
    glints: [
      { left: 46, top: 62, width: 36, height: 20 },
      { left: 30, top: 80, width: 50, height: 18 },
    ],
    rays: { left: 40, top: -30, width: 62, height: 140, angle: 112, focus: '75% 15%' },
    mist: true,
    river: 'accident',
    extras: (
      <Ripples
        at={[
          [46, 76.5],
          [48.5, 74],
          [53.5, 83],
          [63, 88],
          [76, 84],
          [80, 76.5],
          [66.5, 76],
        ]}
        step={0.6}
      />
    ),
  },
  // Story panel 2: the misty marsh. Two lanterns glow on the path, the reeds sway, the water drifts slowly.
  marsh: {
    art: 'reedMarsh',
    anchorX: 0.4,
    wind: [
      { mask: ellipse(14, 14, 14, 4, 40), origin: '14% 0%', amount: 1.4, time: 6, delay: 0 }, // hanging moss, top left
      { mask: ellipse(12, 14, 88, 10, 40), origin: '88% 0%', amount: 1.1, time: 6.6, delay: -2 }, // moss and canopy, top right
      { mask: ellipse(10, 18, 92, 40, 40), origin: '100% 60%', amount: 1.2, time: 5.2, delay: -1.1 }, // palms, right
      { mask: ellipse(5, 13, 4, 88, 40), origin: '4% 100%', amount: 1.8, time: 4.4, delay: -2.8 }, // cattails, bottom left
      { mask: ellipse(10, 18, 90, 84, 40), origin: '90% 100%', amount: 1.6, time: 4.8, delay: -0.5 }, // cattails, bottom right
      { mask: ellipse(7, 9, 63, 56, 40), origin: '63% 64%', amount: 1.2, time: 5, delay: -3.4 }, // reeds on the island
      { mask: ellipse(6, 10, 44, 92, 40), origin: '44% 100%', amount: 1.5, time: 4.6, delay: -1.7 }, // reeds, front
    ],
    glints: [
      { left: 30, top: 74, width: 44, height: 22 },
      { left: 70, top: 62, width: 24, height: 14 },
    ],
    rays: { left: 46, top: -36, width: 56, height: 140, angle: 104, focus: '72% 12%' },
    mist: true,
    river: 'marsh',
    extras: (
      <>
        <Lanterns
          at={[
            [16.3, 42],
            [35.7, 44.8],
          ]}
        />
        <Ripples
          at={[
            [40, 92.5],
            [64, 96],
            [68, 79],
            [72.5, 91.5],
            [55, 74],
          ]}
          step={1.1}
        />
      </>
    ),
  },
  // Story panel 3: the trader hands over the map. Both people stay still; the jungle sways, the river
  // behind them sparkles, the stall's lanterns flicker. Daylight: no fireflies.
  trader: {
    art: 'mapHandover',
    anchorX: 0.65,
    wind: [
      { mask: ellipse(16, 14, 16, 4, 40), origin: '16% 0%', amount: 1.3, time: 6, delay: 0 }, // branches and vines, top left
      { mask: ellipse(10, 16, 6, 78, 40), origin: '0% 100%', amount: 1.7, time: 4.6, delay: -1.3 }, // big leaves, bottom left
      { mask: ellipse(9, 12, 26, 36, 40), origin: '26% 55%', amount: 1, time: 5.4, delay: -2.4 }, // ferns, left
      { mask: ellipse(10, 9, 46, 34, 40), origin: '46% 45%', amount: 0.6, time: 6.8, delay: -3 }, // far jungle across the river
      { mask: ellipse(7, 8, 42, 80, 40), origin: '42% 92%', amount: 1.6, time: 4.4, delay: -0.7 }, // plant by the path
    ],
    glints: [{ left: 33, top: 50, width: 20, height: 16 }],
    rays: { left: 30, top: -40, width: 50, height: 130, angle: 98, focus: '58% 5%' },
    mist: false,
    river: 'trader',
    noFireflies: true,
    extras: (
      <>
        <Lanterns
          at={[
            [68.6, 34],
            [90.3, 15],
            [94.6, 24],
            [95, 65],
          ]}
        />
        <Ripples
          at={[
            [41, 66],
            [53, 73.5],
          ]}
          step={1.4}
        />
      </>
    ),
  },
};

type Props = {
  scene?: SceneName;
  scrim?: boolean | 'even';
  /** true on pages where places in the painting can be clicked: no camera drift, so they stay lined up. */
  still?: boolean;
};

export function AnimatedRiverScene({ scene = 'river', scrim = true, still = false }: Props) {
  const setup = SCENES[scene];
  const art = scenes[setup.art];
  return (
    <>
      <div className={`rscene${still ? ' rscene--still' : ''}`} aria-hidden="true" style={{ '--ax': String(setup.anchorX) } as Vars}>
        {/* A frame with the painting's own shape (1440 x 900), covering the screen like the
            background image did. Everything inside uses painting coordinates, so the moving
            areas stay lined up with the painting on every screen size. */}
        <div className="rscene__camera">
          <img className="rscene__art" src={art} alt="" decoding="async" />
          {setup.wind.map((w, i) => (
            <img
              key={i}
              className="rscene__sway"
              src={art}
              alt=""
              decoding="async"
              style={
                {
                  WebkitMaskImage: w.mask,
                  maskImage: w.mask,
                  transformOrigin: w.origin,
                  '--wind-amount': `${w.amount}deg`,
                  '--wind-time': `${w.time}s`,
                  '--wind-delay': `${w.delay}s`,
                } as Vars
              }
            />
          ))}
          {setup.river && <FlowingRiver art={art} river={setup.river} />}
          {setup.glints.map((g, i) => (
            <div key={i} className="rscene__glints" style={{ left: `${g.left}%`, top: `${g.top}%`, width: `${g.width}%`, height: `${g.height}%` }} />
          ))}
          {setup.extras}
        </div>
        <div
          className="rscene__rays"
          style={
            {
              left: `${setup.rays.left}%`,
              top: `${setup.rays.top}%`,
              width: `${setup.rays.width}%`,
              height: `${setup.rays.height}%`,
              '--ray-angle': `${setup.rays.angle}deg`,
              '--ray-focus': setup.rays.focus,
            } as Vars
          }
        />
        {setup.mist && (
          <>
            <div className="rscene__mist rscene__mist--far" />
            <div className="rscene__mist rscene__mist--near" />
          </>
        )}
      </div>

      {scrim && <div className={`scene__scrim rscene__scrim${scrim === 'even' ? ' rscene__scrim--even' : ''}`} aria-hidden="true" />}

      <div className="rscene__fx" aria-hidden="true">
        {!setup.noFireflies && FIREFLIES.map((f, i) => (
          <span
            key={`f${i}`}
            className="rscene__firefly"
            style={
              {
                left: `${f.x}%`,
                top: `${f.y}%`,
                '--size': `${f.size.toFixed(1)}px`,
                '--dx': `${f.dx.toFixed(0)}px`,
                '--dy': `${f.dy.toFixed(0)}px`,
                '--drift': `${f.drift.toFixed(1)}s`,
                '--blink': `${f.blink.toFixed(1)}s`,
                '--delay': `${f.delay.toFixed(1)}s`,
              } as Vars
            }
          />
        ))}
        {LEAVES.map((l, i) => (
          <span
            key={`l${i}`}
            className="rscene__leaf"
            style={
              {
                left: `${l.x}%`,
                '--size': `${l.size.toFixed(0)}px`,
                '--fall': `${l.fall.toFixed(1)}s`,
                '--sway': `${l.sway.toFixed(1)}s`,
                '--delay': `${l.delay.toFixed(1)}s`,
                '--leaf': l.hue,
              } as Vars
            }
          >
            <span className="rscene__leaf-shape" />
          </span>
        ))}
      </div>
    </>
  );
}
