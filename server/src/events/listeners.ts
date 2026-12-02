// The subscribers to the game's domain events (see gameEvents.ts). Registered once when the server starts.
//   1. Activity log: one JSON line per game event (what happened, to which journey, with what result).
//   2. Leaderboard: when a journey is completed, the cached leaderboard is cleared so the new finisher
//      shows up on the next request. The crossing service never calls the leaderboard directly.
import { clearLeaderboardCache } from '../services/leaderboard.service.ts';
import { gameEvents, type GameEventName } from './gameEvents.ts';

const LOGGED: GameEventName[] = ['crossing.answered', 'hazard.answered', 'region.cleared', 'campaign.completed', 'expedition.failed'];

let registered = false;

export function registerGameEventListeners(): void {
  if (registered) return; // tests may build the app many times; subscribe only once
  registered = true;

  for (const name of LOGGED) {
    gameEvents.on(name, (payload) => {
      // ownerId is an internal ID, not an email: no personal details in the log.
      console.log(JSON.stringify({ event: name, at: new Date().toISOString(), ...payload }));
    });
  }

  gameEvents.on('campaign.completed', () => clearLeaderboardCache());
}
