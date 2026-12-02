// Domain events (3 Dec 2026): the Observer pattern ("Don't call us; we'll call you") on the server.
// Services PUBLISH what happened in the game; listeners SUBSCRIBE and react. The crossing and
// danger-check services do not know who is listening (low coupling): the leaderboard and the activity
// log subscribe in events/listeners.ts without the game code knowing they exist.
//
// Rules:
//   - Events are published only AFTER the database transaction has committed (runAction's afterCommit),
//     so a failed save never announces anything, and a replayed request does not announce it twice.
//   - A listener that throws is logged and skipped: it can never break the request that caused the event.
//   - This is an in-process emitter (Node's EventEmitter), not durable messaging: an event is not kept if
//     the server stops. Listeners must only do work that can be safely lost (logs, caches).
import { EventEmitter } from 'node:events';
import type { CompanionId, RegionId } from '@riverbound/shared';

/** Every event and what it carries. IDs are strings so listeners never hold database objects. */
export type GameEvents = {
  'crossing.answered': {
    ownerId: string;
    campaignId: string;
    regionId: RegionId;
    result: 'perfect' | 'partial' | 'incorrect' | 'timeout';
    coins: number;
    points: number;
    heartsLost: number;
  };
  'hazard.answered': { ownerId: string; campaignId: string; regionId: RegionId; result: 'escaped' | 'caught' | 'timeout'; heartsLost: number };
  'region.cleared': { ownerId: string; campaignId: string; regionId: RegionId; companion: CompanionId | null; bonusPoints: number };
  'campaign.completed': { ownerId: string; campaignId: string; score: number };
  'expedition.failed': { ownerId: string; campaignId: string; regionId: RegionId; cause: 'crossing' | 'hazard' };
};
export type GameEventName = keyof GameEvents;
export type GameEventListener<K extends GameEventName> = (payload: GameEvents[K]) => void;

export class GameEventBus {
  private readonly emitter = new EventEmitter();

  /** Subscribe. Returns a function that unsubscribes again. */
  on<K extends GameEventName>(name: K, listener: GameEventListener<K>): () => void {
    const safe = (payload: GameEvents[K]) => {
      try {
        listener(payload);
      } catch (error) {
        console.error(JSON.stringify({ event: name, listenerError: error instanceof Error ? error.message : String(error) }));
      }
    };
    this.emitter.on(name, safe);
    return () => {
      this.emitter.off(name, safe);
    };
  }

  /** Publish. Every subscribed listener runs once, in the order it subscribed. */
  emit<K extends GameEventName>(name: K, payload: GameEvents[K]): void {
    this.emitter.emit(name, payload);
  }

  listenerCount(name: GameEventName): number {
    return this.emitter.listenerCount(name);
  }
}

/** The one bus the whole server uses. */
export const gameEvents = new GameEventBus();
