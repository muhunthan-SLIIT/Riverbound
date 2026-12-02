// Campfire rest (rules v2.8, 3 Dec 2026). Hearts come back by sitting at the campfire, one at a time:
//   the 1st heart regained in a rest takes 2 minutes, the 2nd 3 more minutes, the 3rd 5 more minutes
//   (2, 5 and 10 minutes in total). Never more than MAX_HEARTS.
// The server keeps the start time, so the rest cannot be sped up from the browser, and it keeps going
// while the player is on another page. Expeditions no longer refill hearts: you leave with what you have
// (at least MIN_HEARTS_TO_LEAVE).
import { MAX_HEARTS } from './constants.ts';

/** Minutes for each heart regained in one rest, in order. */
export const REST_HEART_MINUTES = [2, 3, 5] as const;
/** A trip down the river needs at least this many hearts. */
export const MIN_HEARTS_TO_LEAVE = 1;
/** Rules v2.9: a wrong feeding answer costs this many hearts (like a wrong crossing or danger check). */
export const FEEDING_WRONG_HEART_COST = 1;
/** Feeding needs at least this many hearts to start or to try again. */
export const MIN_HEARTS_TO_FEED = 1;

const MINUTE_MS = 60_000;
/** Elapsed time (ms) at which the 1st, 2nd and 3rd heart arrive: 2, 5 and 10 minutes. */
export const REST_HEART_AT_MS: readonly number[] = REST_HEART_MINUTES.reduce<number[]>(
  (acc, minutes) => [...acc, (acc[acc.length - 1] ?? 0) + minutes * MINUTE_MS],
  [],
);

export type RestProgress = {
  /** Hearts the player has now (start + earned). */
  hearts: number;
  /** Hearts earned so far in this rest. */
  earned: number;
  /** Hearts still missing when the rest started. */
  needed: number;
  /** Elapsed ms at which the next heart arrives, or null when full. */
  nextHeartAtMs: number | null;
  /** Elapsed ms at which the rest is complete (all missing hearts back). */
  fullAtMs: number;
  /** True when all missing hearts are back. */
  done: boolean;
};

export function restProgress(heartsAtStart: number, elapsedMs: number, maxHearts: number = MAX_HEARTS): RestProgress {
  const start = Math.max(0, Math.min(maxHearts, Math.floor(heartsAtStart)));
  const needed = Math.min(maxHearts - start, REST_HEART_AT_MS.length);
  const elapsed = Math.max(0, elapsedMs);
  let earned = 0;
  while (earned < needed && elapsed >= (REST_HEART_AT_MS[earned] ?? Infinity)) earned += 1;
  return {
    hearts: start + earned,
    earned,
    needed,
    nextHeartAtMs: earned < needed ? (REST_HEART_AT_MS[earned] ?? null) : null,
    fullAtMs: needed > 0 ? (REST_HEART_AT_MS[needed - 1] ?? 0) : 0,
    done: earned >= needed,
  };
}
