// River swim (1 Dec 2026): the "runner" between crossings, like Temple Run / Subway Surfers but swimming.
// Pure game logic with no browser code, so it can be tested with node:test. Drawing is in draw.ts.
//
// PRESENTATION ONLY. The swim never decides coins, hearts, points or progress: the server does that at
// each crossing. A hit here only slows the explorer down for a moment (the browser cannot be trusted
// to report hits honestly, so they are never allowed to matter for the game's economy).
//
// The course: three lanes (0 left, 1 middle, 2 right), obstacles placed at distances along the river,
// and a sunken wreck at the end where the next counting crossing opens.
//   rock, crocodile, whirlpool  -> change lane
//   log (floating low)          -> jump over it, or change lane
//   branch (hanging low)        -> dive under it, or change lane
// Spawns are seeded, so the same seed always gives the same river (and tests are repeatable), and every
// row of obstacles always leaves a way through.

import { hazardFor } from './hazards.ts';

export type Lane = 0 | 1 | 2;
export type ObstacleKind = 'rock' | 'log' | 'branch' | 'croc' | 'whirlpool';
export type SwimMove = 'swim' | 'jump' | 'dive';

export type Obstacle = {
  id: number;
  kind: ObstacleKind;
  lane: Lane;
  /** Distance along the course (metres) where the obstacle sits. */
  at: number;
  hit: boolean;
  passed: boolean;
};

export type SwimConfig = {
  /** Course length in metres; the wreck sits at the end. */
  length: number;
  /** Cruising speed, metres per second. */
  speed: number;
  /** Gap between obstacle rows, metres [min, max]. */
  gap: readonly [number, number];
  kinds: readonly ObstacleKind[];
  /** Chance (0-1) that a row blocks two lanes instead of one. */
  doubleChance: number;
};

export type SwimEvent =
  | { type: 'hit'; kind: ObstacleKind }
  | { type: 'dodge'; kind: ObstacleKind }
  | { type: 'jump' }
  | { type: 'dive' }
  | { type: 'finish' };

export type SwimState = {
  time: number;
  distance: number;
  speed: number;
  /** Lane the explorer is heading for. */
  lane: Lane;
  /** Smooth position between lanes (0-2), for drawing and collisions. */
  laneX: number;
  move: SwimMove;
  moveUntil: number;
  obstacles: Obstacle[];
  nextRowAt: number;
  hits: number;
  dodges: number;
  invulnerableUntil: number;
  slowUntil: number;
  finished: boolean;
  seed: number;
  nextId: number;
};

export type SwimInput = { left?: boolean; right?: boolean; up?: boolean; down?: boolean };

/** How far ahead obstacles are placed (they appear at the horizon). */
export const VIEW_AHEAD = 70;
/** No obstacles this close to the wreck, so the arrival is calm. */
const FINISH_CLEAR = 22;
const FIRST_ROW_AT = 26;
const JUMP_TIME = 0.75;
const DIVE_TIME = 0.8;
const HIT_SLOW_TIME = 1.2;
const HIT_SLOW_FACTOR = 0.55;
const INVULNERABLE_TIME = 1.0;
/** How close (metres, along the river) counts as touching an obstacle. */
const HIT_DEPTH = 0.9;
/** How close (lanes) counts as being in the obstacle's lane. */
const HIT_WIDTH = 0.42;
const LANE_SPEED = 9; // lanes per second when changing lane

/** Small seeded random number generator (mulberry32). Returns [value 0-1, next seed]. */
function random(seed: number): [number, number] {
  let t = (seed + 0x6d2b79f5) | 0;
  const next = t;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, next];
}

export function createSwim(config: SwimConfig, seed: number): SwimState {
  const state: SwimState = {
    time: 0,
    distance: 0,
    speed: config.speed,
    lane: 1,
    laneX: 1,
    move: 'swim',
    moveUntil: 0,
    obstacles: [],
    nextRowAt: FIRST_ROW_AT,
    hits: 0,
    dodges: 0,
    invulnerableUntil: 0,
    slowUntil: 0,
    finished: false,
    seed: seed >>> 0 || 1,
    nextId: 1,
  };
  spawnAhead(state, config);
  return state;
}

function rand(state: SwimState): number {
  const [value, next] = random(state.seed);
  state.seed = next;
  return value;
}

function pick<T>(state: SwimState, items: readonly T[]): T {
  const item = items[Math.floor(rand(state) * items.length)];
  if (item === undefined) throw new Error('pick from an empty list');
  return item;
}

/** Places rows of obstacles up to VIEW_AHEAD metres in front of the explorer. */
function spawnAhead(state: SwimState, config: SwimConfig): void {
  const lastRow = config.length - FINISH_CLEAR;
  while (state.nextRowAt <= Math.min(state.distance + VIEW_AHEAD, lastRow)) {
    const lanes: Lane[] = [0, 1, 2];
    const blocked: Lane[] = [];
    const first = pick(state, lanes);
    blocked.push(first);
    if (rand(state) < config.doubleChance) {
      blocked.push(pick(state, lanes.filter((l) => l !== first)));
    }
    // Two blocked lanes: at least one of them must be jumpable/divable, or the third lane is free anyway.
    for (const lane of blocked) {
      state.obstacles.push({ id: state.nextId++, kind: pick(state, config.kinds), lane, at: state.nextRowAt, hit: false, passed: false });
    }
    const [min, max] = config.gap;
    state.nextRowAt += min + rand(state) * (max - min);
  }
}

/** True if this move gets the explorer safely past this kind of obstacle without changing lane. */
/** Does this move get the swimmer past a danger of this kind? Each danger class decides (hazards.ts). */
export function clears(kind: ObstacleKind, move: SwimMove): boolean {
  return hazardFor(kind).clears(move);
}

/**
 * Advances the swim by dt seconds. Mutates and returns the same state (it runs every frame, so it
 * avoids creating garbage). Input is one-shot: pass the keys pressed since the last step.
 */
export function stepSwim(state: SwimState, config: SwimConfig, dt: number, input: SwimInput = {}): SwimEvent[] {
  const events: SwimEvent[] = [];
  if (state.finished) return events;
  const step = Math.min(Math.max(dt, 0), 0.1); // a long pause (tab switch) never teleports the explorer
  state.time += step;

  // Input: change lane, jump or dive (one move at a time).
  if (input.left && state.lane > 0) state.lane = (state.lane - 1) as Lane;
  if (input.right && state.lane < 2) state.lane = (state.lane + 1) as Lane;
  if (state.move !== 'swim' && state.time >= state.moveUntil) state.move = 'swim';
  if (state.move === 'swim') {
    if (input.up) {
      state.move = 'jump';
      state.moveUntil = state.time + JUMP_TIME;
      events.push({ type: 'jump' });
    } else if (input.down) {
      state.move = 'dive';
      state.moveUntil = state.time + DIVE_TIME;
      events.push({ type: 'dive' });
    }
  }

  // Glide towards the chosen lane.
  const towards = state.lane - state.laneX;
  const glide = LANE_SPEED * step;
  state.laneX = Math.abs(towards) <= glide ? state.lane : state.laneX + Math.sign(towards) * glide;

  // Speed: slowed for a moment after a hit, then back to cruising (a little faster as the course goes on).
  const cruise = config.speed * (1 + 0.15 * Math.min(1, state.distance / config.length));
  state.speed = state.time < state.slowUntil ? cruise * HIT_SLOW_FACTOR : cruise;
  state.distance = Math.min(config.length, state.distance + state.speed * step);

  // Collisions and dodges.
  for (const o of state.obstacles) {
    if (o.passed) continue;
    const ahead = o.at - state.distance;
    if (ahead < -HIT_DEPTH) {
      o.passed = true;
      if (!o.hit) {
        state.dodges += 1;
        events.push({ type: 'dodge', kind: o.kind });
      }
      continue;
    }
    if (o.hit || ahead > HIT_DEPTH) continue;
    const sameLane = Math.abs(state.laneX - o.lane) < HIT_WIDTH;
    if (!sameLane || clears(o.kind, state.move) || state.time < state.invulnerableUntil) continue;
    o.hit = true;
    state.hits += 1;
    state.slowUntil = state.time + HIT_SLOW_TIME;
    state.invulnerableUntil = state.time + INVULNERABLE_TIME;
    events.push({ type: 'hit', kind: o.kind });
  }

  // Forget obstacles far behind; place new ones ahead.
  state.obstacles = state.obstacles.filter((o) => o.at > state.distance - 12);
  spawnAhead(state, config);

  if (state.distance >= config.length) {
    state.finished = true;
    events.push({ type: 'finish' });
  }
  return events;
}

/**
 * "Calm swim": steers by itself for players who cannot or do not want to play the reflex part.
 * Looks at the obstacles just ahead and picks a free lane, or jumps/dives when that is enough.
 */
export function autoInput(state: SwimState): SwimInput {
  const soon = state.obstacles.filter((o) => !o.passed && !o.hit && o.at - state.distance > -0.5 && o.at - state.distance < 14);
  // Passing through a lane is safe while its obstacle is still a few metres away (a lane change is quick).
  const closeIn = (lane: number) => soon.some((o) => o.lane === lane && o.at - state.distance < 5);
  const blocking = soon.filter((o) => o.lane === state.lane);
  if (blocking.length === 0) return {};

  const nearest = blocking.reduce((a, b) => (a.at < b.at ? a : b));
  // Prefer moving to a lane with nothing in it.
  const free = ([0, 1, 2] as Lane[]).filter((l) => !soon.some((o) => o.lane === l));
  const reachable = free.filter((l) => Math.abs(l - state.lane) === 1 || (Math.abs(l - state.lane) === 2 && !closeIn(1)));
  if (reachable.length > 0) {
    const target = reachable.reduce((a, b) => (Math.abs(a - state.lane) <= Math.abs(b - state.lane) ? a : b));
    return target < state.lane ? { left: true } : { right: true };
  }
  // Nowhere free: jump a log or dive under a branch when it is close.
  const ahead = nearest.at - state.distance;
  if (ahead < 3.2 && state.move === 'swim') {
    if (nearest.kind === 'log') return { up: true };
    if (nearest.kind === 'branch') return { down: true };
  }
  return {};
}

/** Settings for each region: calm at Shallow Bend, busy and fast in the gorge. */
export const SWIM_COURSES = {
  shallow_bend: { length: 220, speed: 11, gap: [17, 25], kinds: ['rock', 'log', 'branch'], doubleChance: 0 },
  reed_marsh: { length: 260, speed: 12.5, gap: [14, 21], kinds: ['rock', 'log', 'branch', 'whirlpool'], doubleChance: 0.2 },
  rapid_gorge: { length: 310, speed: 14.5, gap: [12, 18], kinds: ['rock', 'log', 'branch', 'croc', 'whirlpool'], doubleChance: 0.35 },
  final_crossing: { length: 310, speed: 15, gap: [12, 17], kinds: ['rock', 'log', 'branch', 'croc', 'whirlpool'], doubleChance: 0.35 },
} as const satisfies Record<string, SwimConfig>;
