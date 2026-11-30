// Camp walk animation (17 Nov 2026).
// When the player clicks a place in the camp painting, their explorer (Alex or Finn, painted walking
// sprites made from their portraits) steps out of the
// tent with the wooden ramp, walks along the dirt paths to that place, and only then does the page open.
// Presentation only: the click itself still goes to a normal link/route, nothing is granted here.
// Click again or press Escape to skip the walk. With reduced motion the page opens straight away.
import { forwardRef, useImperativeHandle, useRef } from 'react';
import type { CharacterId } from '@riverbound/shared';
import { walkers } from '../../assets/art.ts';

type Point = readonly [x: number, y: number]; // % of the painting (1440 x 900), at the explorer's feet

/** Inside the tent door, down the ramp, then the middle of the camp (the "hub"). */
const TENT_DOOR: Point = [36.8, 25.6];
const TENT_ROUTE: Point[] = [TENT_DOOR, [39.4, 30], [41, 36]];
const HUB: Point = [41, 36];

/** From the hub to where the explorer stands at each place. Paths follow the dirt tracks in the painting. */
const ROUTES: Record<string, Point[]> = {
  companions: [[35, 34], [27.6, 30.6]],
  rack: [[36.5, 42], [34, 47]],
  merchant: [[50, 37.5], [56.5, 39.5]],
  map: [[53, 41], [63.5, 46.5]],
  campfire: [[41, 44], [42.4, 49.5]],
  dock: [[38, 46], [37, 57], [31.5, 65]],
  pen: [[40, 47], [44, 58], [57, 62.5], [62, 72]],
};

/** Places the explorer goes inside, so they fade out on arrival. */
const GOES_INSIDE = new Set(['companions']);

const SPEED = 63; // painting pixels per second
const toPx = ([x, y]: Point) => [x * 14.4, y * 9] as const;
const distance = (a: Point, b: Point) => {
  const [ax, ay] = toPx(a);
  const [bx, by] = toPx(b);
  return Math.hypot(bx - ax, by - ay);
};
/** Things further up the painting are further away, so the explorer is a little smaller there. */
const depthScale = (y: number) => 0.78 + (y / 100) * 0.42;

export type CampWalkerHandle = {
  /** Walks to a place. Resolves when the explorer arrives (or the walk is skipped). */
  walkTo: (placeKey: string) => Promise<void>;
  isWalking: () => boolean;
  /** Jumps to the end of the current walk. */
  skip: () => void;
};

export const CampWalker = forwardRef<CampWalkerHandle, { character: CharacterId }>(function CampWalker({ character }, ref) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const faceRef = useRef<HTMLDivElement | null>(null);
  const at = useRef<string>('tent');
  const running = useRef<Animation[]>([]);

  useImperativeHandle(ref, () => ({
    isWalking: () => running.current.length > 0,
    skip: () => {
      for (const a of running.current) a.finish();
    },
    walkTo: async (placeKey) => {
      const root = rootRef.current;
      const face = faceRef.current;
      const route = ROUTES[placeKey];
      if (!root || !face || !route) return;
      if (running.current.length) return;

      const fromTent = at.current === 'tent' || GOES_INSIDE.has(at.current);
      const back = ROUTES[at.current];
      const start: Point[] = fromTent || !back ? TENT_ROUTE : [...[...back].reverse(), HUB];
      const points: Point[] = [...start, ...route];
      const segments = points.slice(1).map((to, i) => {
        const from = points[i] ?? to;
        return { from, to, len: distance(from, to) };
      });
      const total = segments.reduce((sum, seg) => sum + seg.len, 0) || 1;
      const duration = Math.min(10000, Math.max(4000, (total / SPEED) * 1000));
      const inside = GOES_INSIDE.has(placeKey);

      const frame = (p: Point, offset: number, opacity: number): Keyframe => ({
        offset,
        left: `${p[0]}%`,
        top: `${p[1]}%`,
        opacity,
        transform: `translate(-50%, -100%) scale(${depthScale(p[1]).toFixed(3)})`,
      });
      const moves: Keyframe[] = [frame(points[0] ?? TENT_DOOR, 0, fromTent ? 0 : 1)];
      // Face the way the explorer is walking on each stretch.
      const facing: Keyframe[] = [];
      let travelled = 0;
      segments.forEach((seg, i) => {
        const left = seg.to[0] < seg.from[0];
        facing.push({ offset: travelled / total, transform: `scaleX(${left ? -1 : 1})`, easing: 'step-end' });
        travelled += seg.len;
        const last = i === segments.length - 1;
        moves.push(frame(seg.to, Math.min(1, travelled / total), inside && last ? 0 : 1));
      });
      facing.push({ offset: 1, transform: facing.at(-1)?.transform ?? 'scaleX(1)' });

      root.classList.add('camp-walker--walking');
      const move = root.animate(moves, { duration, easing: 'linear', fill: 'forwards' });
      const turn = face.animate(facing, { duration, fill: 'forwards' });
      running.current = [move, turn];
      try {
        await move.finished;
      } catch {
        /* cancelled when the page closes */
      }
      if (root.isConnected) {
        move.commitStyles();
        turn.commitStyles();
      }
      move.cancel();
      turn.cancel();
      running.current = [];
      root.classList.remove('camp-walker--walking');
      at.current = placeKey;
    },
  }));

  const [x, y] = TENT_DOOR;
  return (
    <div
      ref={rootRef}
      className="camp-walker"
      aria-hidden="true"
      style={{ left: `${x}%`, top: `${y}%`, opacity: 0, transform: `translate(-50%, -100%) scale(${depthScale(y)})` }}
    >
      <div ref={faceRef} className="camp-walker__face">
        <ExplorerFigure character={character} />
      </div>
    </div>
  );
});

/**
 * The explorer's painted walking sprite: two frames side by side (one stride, then the other), made
 * from the character-selection portraits. CSS swaps the frames while walking; the art faces right.
 */
function ExplorerFigure({ character }: { character: CharacterId }) {
  return <div className="camp-walker__sprite" style={{ backgroundImage: `url(${walkers[character]})` }} />;
}
