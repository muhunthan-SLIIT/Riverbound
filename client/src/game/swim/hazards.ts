// River dangers as classes (3 Dec 2026): polymorphism, as in the lecture's "players, animals and monsters
// are all living beings" example. Every danger IS a RiverHazard, and every one answers the same message,
// clears(move): "does this move get the swimmer past me?", in its own way:
//   Log        a jump clears it
//   Branch     a dive clears it (swim under it)
//   Rock, Crocodile, Whirlpool   nothing clears them: only changing lane avoids them (the base answer)
// The swim engine just calls hazardFor(kind).clears(move): no if/switch on the kind anywhere, so adding a
// new danger means adding one class here and nothing in the engine.
import type { ObstacleKind, SwimMove } from './engine.ts';

/** Abstract: a danger in the river. Subclasses must give their kind and name; clears() may be overridden. */
export abstract class RiverHazard {
  abstract readonly kind: ObstacleKind;
  /** How the danger is named to the player, e.g. "You hit a crocodile!". */
  abstract readonly name: string;

  /** Default: no move gets past this danger; the swimmer must change lane. */
  clears(_move: SwimMove): boolean {
    return false;
  }

  /** True when only changing lane avoids this danger (jumping or diving never does). */
  get laneChangeOnly(): boolean {
    return !this.clears('jump') && !this.clears('dive');
  }
}

export class Rock extends RiverHazard {
  readonly kind = 'rock' as const;
  readonly name = 'a rock';
}

export class Log extends RiverHazard {
  readonly kind = 'log' as const;
  readonly name = 'a log';
  override clears(move: SwimMove): boolean {
    return move === 'jump';
  }
}

export class Branch extends RiverHazard {
  readonly kind = 'branch' as const;
  readonly name = 'a branch';
  override clears(move: SwimMove): boolean {
    return move === 'dive';
  }
}

export class Crocodile extends RiverHazard {
  readonly kind = 'croc' as const;
  readonly name = 'a crocodile';
}

export class Whirlpool extends RiverHazard {
  readonly kind = 'whirlpool' as const;
  readonly name = 'a whirlpool';
}

/** One object per kind of danger (they hold no state, so they can be shared). */
const HAZARDS: Record<ObstacleKind, RiverHazard> = {
  rock: new Rock(),
  log: new Log(),
  branch: new Branch(),
  croc: new Crocodile(),
  whirlpool: new Whirlpool(),
};

export function hazardFor(kind: ObstacleKind): RiverHazard {
  return HAZARDS[kind];
}
