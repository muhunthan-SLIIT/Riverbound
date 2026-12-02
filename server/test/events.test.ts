// Domain events (Observer pattern): the bus delivers to every subscriber, a failing listener cannot break
// the others or the request, unsubscribing works, and the server registers its listeners only once.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { GameEventBus, gameEvents } from '../src/events/gameEvents.ts';
import { registerGameEventListeners } from '../src/events/listeners.ts';

const completed = { ownerId: 'u1', campaignId: 'c1', score: 950 };

describe('game events (observer pattern)', () => {
  it('delivers an event to every subscriber, in order', () => {
    const bus = new GameEventBus();
    const seen: string[] = [];
    bus.on('campaign.completed', (e) => seen.push(`log:${e.score}`));
    bus.on('campaign.completed', (e) => seen.push(`leaderboard:${e.campaignId}`));
    bus.emit('campaign.completed', completed);
    assert.deepEqual(seen, ['log:950', 'leaderboard:c1']);
  });

  it('a listener that throws does not stop the others or the publisher', (t) => {
    t.mock.method(console, 'error', () => undefined); // keep the test output clean
    const bus = new GameEventBus();
    const seen: string[] = [];
    bus.on('campaign.completed', () => {
      throw new Error('broken listener');
    });
    bus.on('campaign.completed', () => seen.push('still called'));
    assert.doesNotThrow(() => bus.emit('campaign.completed', completed));
    assert.deepEqual(seen, ['still called']);
  });

  it('unsubscribing stops further events', () => {
    const bus = new GameEventBus();
    let count = 0;
    const off = bus.on('region.cleared', () => (count += 1));
    const event = { ownerId: 'u1', campaignId: 'c1', regionId: 'shallow_bend' as const, companion: 'mira' as const, bonusPoints: 150 };
    bus.emit('region.cleared', event);
    off();
    bus.emit('region.cleared', event);
    assert.equal(count, 1);
  });

  it('the server subscribes its listeners once, however many times the app is built', () => {
    registerGameEventListeners();
    const after = gameEvents.listenerCount('campaign.completed');
    registerGameEventListeners();
    assert.equal(gameEvents.listenerCount('campaign.completed'), after);
    assert.equal(after, 2); // the activity log and the leaderboard cache
  });
});
