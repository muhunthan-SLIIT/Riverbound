// Campfire rest (rules v2.8, 3 Dec 2026). Hearts come back by sitting at the campfire, one at a time.
// Rules v2.11 (4 Dec 2026): every heart takes 30 seconds (30 s, 1 min and 1 min 30 s in total; it was
// 2, 3 and 5 minutes). Never more than MAX_HEARTS.
// The server keeps the start time, so the rest cannot be sped up from the browser, and it keeps going
// while the player is on another page. Expeditions no longer refill hearts: you leave with what you have
// (at least MIN_HEARTS_TO_LEAVE).
import { MAX_HEARTS } from './constants.ts';

/** Seconds for each heart regained in one rest, in order (rules v2.11: 30 s each). */
export const REST_HEART_SECONDS = [30, 30, 30] as const;
/** A trip down the river needs at least this many hearts. */
export const MIN_HEARTS_TO_LEAVE = 1;
/** Rules v2.9: a wrong feeding answer costs this many hearts (like a wrong crossing or danger check). */
export const FEEDING_WRONG_HEART_COST = 1;
/** Feeding needs at least this many hearts to start or to try again. */
export const MIN_HEARTS_TO_FEED = 1;

const SECOND_MS = 1000;
/** Elapsed time (ms) at which the 1st, 2nd and 3rd heart arrive: 30, 60 and 90 seconds. */
export const REST_HEART_AT_MS: readonly number[] = REST_HEART_SECONDS.reduce<number[]>(
  (acc, seconds) => [...acc, (acc[acc.length - 1] ?? 0) + seconds * SECOND_MS],
  [],
);

/** "30 s", "1 min", "1 min 30 s": how long a rest takes, in words for the screen. */
export function restDurationText(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  if (m === 0) return `${s} s`;
  return s === 0 ? `${m} min` : `${m} min ${s} s`;
}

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
