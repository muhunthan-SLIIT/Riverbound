// The feeding question sent to the browser hides the picture's counts until it is answered (3 Dec 2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeQuestion } from '../../shared/src/rules/feeding.ts';
import { toFeedingChallengeDTO } from '../src/services/dto.ts';
import type { ChallengeDoc } from '../src/models/index.ts';

const question = makeQuestion('total_food', { fish: 7, crates: 3, perCrate: 6, needPerFish: 2 });
const id = { toString: () => '64b000000000000000000001' };
const batch = { toString: () => '64b000000000000000000002' };

function challenge(status: string, withPicture: boolean): ChallengeDoc {
  return { _id: id, batch, feeding: question, status, content: withPicture ? { toString: () => 'c' } : null } as unknown as ChallengeDoc;
}

test('open picture question: no fish or chest count in the params or the text', () => {
  const dto = toFeedingChallengeDTO(challenge('open', true));
  assert.equal(dto.question.params.fish, null);
  assert.equal(dto.question.params.crates, null);
  assert.equal(dto.question.params.perCrate, 6);
  assert.ok(!dto.question.text.includes('7 fish') && !dto.question.text.includes('3 food chests'), dto.question.text);
  assert.ok(!JSON.stringify(dto).includes('"fish":7'));
  assert.ok(dto.imageUrl?.startsWith('/api/challenges/'));
});

test('after the answer the counts come back, for the result and the worked steps', () => {
  const dto = toFeedingChallengeDTO(challenge('wrong', true));
  assert.equal(dto.question.params.fish, 7);
  assert.equal(dto.question.params.crates, 3);
  assert.ok(Array.isArray(dto.workedSolution));
});

test('an old question with no picture keeps its numbers (there is nothing to count)', () => {
  const dto = toFeedingChallengeDTO(challenge('open', false));
  assert.equal(dto.question.params.fish, 7);
  assert.equal(dto.imageUrl, null);
});
