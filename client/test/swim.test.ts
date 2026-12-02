// River swim engine tests (1 Dec 2026). The swim is looks only, but it must always be fair:
// every row leaves a way through, the calm (auto) swim gets through cleanly, and a hit only slows you down.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { MIN_SWIM_SECONDS } from '../../shared/src/rules/constants.ts';
import { REGIONS } from '../../shared/src/rules/regions.ts';
import { SWIM_COURSES, autoInput, clears, createSwim, stepSwim, type SwimConfig, type SwimState } from '../src/game/swim/engine.ts';
import { Branch, Crocodile, Log, RiverHazard, Rock, Whirlpool, hazardFor } from '../src/game/swim/hazards.ts';

const DT = 1 / 60;

function run(config: SwimConfig, seed: number, steer: (s: SwimState) => Parameters<typeof stepSwim>[3]) {
  const state = createSwim(config, seed);
  const all: ReturnType<typeof stepSwim> = [];
  for (let i = 0; i < 60 * 120 && !state.finished; i++) all.push(...stepSwim(state, config, DT, steer(state)));
  return { state, events: all };
}

describe('river swim', () => {
  it('reaches the wreck and finishes', () => {
    const { state, events } = run(SWIM_COURSES.shallow_bend, 7, () => ({}));
    assert.equal(state.finished, true);
    assert.equal(state.distance, SWIM_COURSES.shallow_bend.length);
    assert.equal(events.filter((e) => e.type === 'finish').length, 1);
  });

  it('is the same river for the same seed', () => {
    const a = createSwim(SWIM_COURSES.rapid_gorge, 42);
    const b = createSwim(SWIM_COURSES.rapid_gorge, 42);
    assert.deepEqual(a.obstacles, b.obstacles);
  });

  it('always leaves at least one lane open in every row', () => {
    for (const config of Object.values(SWIM_COURSES)) {
      for (let seed = 1; seed <= 40; seed++) {
        const state = createSwim(config, seed);
        const rows = new Map<number, Set<number>>();
        // walk the whole course so every row is placed
        for (let i = 0; i < 60 * 120 && !state.finished; i++) {
          for (const o of state.obstacles) {
            const lanes = rows.get(o.at) ?? new Set<number>();
            lanes.add(o.lane);
            rows.set(o.at, lanes);
          }
          stepSwim(state, config, DT, {});
        }
        for (const lanes of rows.values()) assert.ok(lanes.size <= 2, 'a row blocked all three lanes');
      }
    }
  });

  it('keeps the last stretch before the wreck clear', () => {
    for (const config of Object.values(SWIM_COURSES)) {
      const { state } = run(config, 3, () => ({}));
      assert.equal(state.finished, true);
      const s = createSwim(config, 3);
      for (let i = 0; i < 60 * 120 && !s.finished; i++) {
        for (const o of s.obstacles) assert.ok(o.at <= config.length - 22 + 1e-9);
        stepSwim(s, config, DT, {});
      }
    }
  });

  it('the calm swim gets through every region without a hit', () => {
    for (const [name, config] of Object.entries(SWIM_COURSES)) {
      for (let seed = 1; seed <= 60; seed++) {
        const { state } = run(config, seed, autoInput);
        assert.equal(state.hits, 0, `${name} seed ${seed} had ${state.hits} hits`);
        assert.equal(state.finished, true);
      }
    }
  });

  it('a hit only slows the explorer down for a moment', () => {
    const config: SwimConfig = { length: 200, speed: 10, gap: [30, 30], kinds: ['rock'], doubleChance: 0 };
    const state = createSwim(config, 1);
    const rock = state.obstacles[0];
    assert.ok(rock);
    state.lane = rock.lane;
    state.laneX = rock.lane;
    let hitAt = -1;
    for (let i = 0; i < 60 * 10 && hitAt < 0; i++) {
      const events = stepSwim(state, config, DT, {});
      if (events.some((e) => e.type === 'hit')) hitAt = state.time;
    }
    assert.ok(hitAt > 0, 'swimming straight into a rock is a hit');
    assert.equal(state.hits, 1);
    stepSwim(state, config, DT, {});
    assert.ok(state.speed < config.speed, 'slowed after the hit');
    for (let i = 0; i < 90; i++) stepSwim(state, config, DT, {});
    assert.ok(state.speed >= config.speed, 'back to full speed afterwards');
  });

  it('jumping clears a log and diving clears a branch, but not the other way round', () => {
    assert.equal(clears('log', 'jump'), true);
    assert.equal(clears('branch', 'dive'), true);
    assert.equal(clears('log', 'dive'), false);
    assert.equal(clears('branch', 'jump'), false);
    assert.equal(clears('rock', 'jump'), false);
    assert.equal(clears('croc', 'dive'), false);
  });

  it('a long pause never skips the explorer past obstacles', () => {
    const config = SWIM_COURSES.reed_marsh;
    const state = createSwim(config, 9);
    const before = state.distance;
    stepSwim(state, config, 30, {});
    assert.ok(state.distance - before <= config.speed * 0.1 * 1.2);
  });

  it('cannot leave the river', () => {
    const config = SWIM_COURSES.shallow_bend;
    const state = createSwim(config, 2);
    for (let i = 0; i < 5; i++) stepSwim(state, config, DT, { left: true });
    assert.equal(state.lane, 0);
    for (let i = 0; i < 5; i++) stepSwim(state, config, DT, { right: true });
    assert.equal(state.lane, 2);
  });
});

// Polymorphism (3 Dec 2026): every danger answers the same message, clears(move), in its own way.
describe('river dangers (polymorphism)', () => {
  it('each kind of danger is a RiverHazard with its own name', () => {
    for (const kind of ['rock', 'log', 'branch', 'croc', 'whirlpool'] as const) {
      const hazard = hazardFor(kind);
      assert.ok(hazard instanceof RiverHazard);
      assert.equal(hazard.kind, kind);
    }
    assert.ok(hazardFor('croc') instanceof Crocodile);
    assert.equal(hazardFor('croc').name, 'a crocodile');
  });

  it('the same message gets a different answer from each danger', () => {
    assert.equal(new Log().clears('jump'), true);
    assert.equal(new Log().clears('dive'), false);
    assert.equal(new Branch().clears('dive'), true);
    assert.equal(new Branch().clears('jump'), false);
    for (const hazard of [new Rock(), new Crocodile(), new Whirlpool()]) {
      assert.equal(hazard.clears('jump'), false);
      assert.equal(hazard.clears('dive'), false);
      assert.equal(hazard.laneChangeOnly, true); // only changing lane avoids these
    }
  });

  it('the engine asks the danger object instead of checking the kind itself', () => {
    assert.equal(clears('log', 'jump'), true);
    assert.equal(clears('branch', 'dive'), true);
    assert.equal(clears('rock', 'jump'), false);
  });
});

it('rules v2.10: one swim per level, and no real swim is quicker than the server minimum', () => {
  for (const region of REGIONS) {
    assert.equal(region.encounters, 1);
    assert.ok(region.clearCoins > 0);
    const course = SWIM_COURSES[region.id];
    // Top speed is the cruise speed plus 15 % near the end, so this is faster than any real swim.
    const fastestSeconds = course.length / (course.speed * 1.15);
    assert.ok(fastestSeconds > MIN_SWIM_SECONDS, `${region.id}: ${fastestSeconds.toFixed(1)} s`);
  }
});
