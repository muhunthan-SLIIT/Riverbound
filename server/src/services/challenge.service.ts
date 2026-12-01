// Shared entry points for /challenges/:id — sends feeding, crossing and danger-check challenges to the right service.
import type { Types } from 'mongoose';
import type { ChallengeDTO } from '@riverbound/shared';
import { Challenge } from '../models/index.ts';
import { notFound } from '../utils/errors.ts';
import * as crossing from './crossing.service.ts';
import * as feeding from './feeding.service.ts';
import * as hazard from './hazard.service.ts';

async function challengeType(challengeId: Types.ObjectId, ownerId: Types.ObjectId): Promise<'feeding' | 'crossing' | 'hazard'> {
  const found = await Challenge.findOne({ _id: challengeId, owner: ownerId }).select('type').lean();
  if (!found) throw notFound();
  return found.type;
}

export async function getAnyChallenge(challengeId: Types.ObjectId, ownerId: Types.ObjectId): Promise<ChallengeDTO> {
  const type = await challengeType(challengeId, ownerId);
  if (type === 'crossing') return crossing.getCrossing(challengeId, ownerId);
  if (type === 'hazard') return hazard.getHazard(challengeId, ownerId);
  return feeding.getChallenge(challengeId, ownerId);
}

export async function answerAnyChallenge(challengeId: Types.ObjectId, ownerId: Types.ObjectId, key: string, body: unknown) {
  const type = await challengeType(challengeId, ownerId);
  if (type === 'crossing') return crossing.answerCrossing(challengeId, ownerId, key, body);
  if (type === 'hazard') return hazard.answerHazard(challengeId, ownerId, key, body);
  return feeding.answerFeeding(challengeId, ownerId, key, body);
}

/** A picture that is really broken on the server: crossings get a new picture; danger checks close with no penalty. */
export async function replaceAnyChallenge(challengeId: Types.ObjectId, ownerId: Types.ObjectId, key: string) {
  return (await challengeType(challengeId, ownerId)) === 'hazard'
    ? hazard.skipBrokenHazard(challengeId, ownerId, key)
    : crossing.replaceCrossing(challengeId, ownerId, key);
}
