// Danger checks (rules v2.6, 2 Dec 2026): hitting a danger during the river swim (a rock, crocodile,
// log or whirlpool) opens a quick Fish API counting picture.
//   both counts right -> you escape, nothing lost
//   anything else     -> you lose 1 heart (0 hearts = the expedition ends, back to camp)
// A danger check never pays coins or points, so hitting dangers on purpose cannot earn anything.
// v2.7 (2 Dec 2026): EVERY hit opens a danger check (the old limit of 2 per swim is gone). The swim
// engine gives a short safe moment after each hit, so one obstacle never counts twice.

export type HazardCategory = 'escaped' | 'caught' | 'timeout';

export type HazardInput = {
  fishAnswer: number | null;
  chestAnswer: number | null;
  fishCount: number;
  chestCount: number;
  heartsBefore: number;
  expired: boolean;
};

export type HazardOutcome = { category: HazardCategory; heartsAfter: number; failed: boolean };

export function resolveHazard(input: HazardInput): HazardOutcome {
  const loseHeart = (category: HazardCategory): HazardOutcome => {
    const heartsAfter = Math.max(0, input.heartsBefore - 1);
    return { category, heartsAfter, failed: heartsAfter === 0 };
  };
  if (input.expired) return loseHeart('timeout');
  const escaped = input.fishAnswer === input.fishCount && input.chestAnswer === input.chestCount;
  return escaped ? { category: 'escaped', heartsAfter: input.heartsBefore, failed: false } : loseHeart('caught');
}
