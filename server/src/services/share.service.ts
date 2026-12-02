// "Share my result" links (3 Dec 2026). A finished journey can be shared as a link that anyone can open
// without signing in: /share/<JWT>. The token itself carries the public result (explorer name, score,
// crew, accuracy, finish date) and is signed by the server, so opening a link needs NO database lookup
// (stateless), and changing the score in a link makes the signature check fail.
// The token never holds an email, account ID or campaign ID, because anyone can read a JWT's contents.
import type { Types } from 'mongoose';
import { COMPANION_IDS, perfectRate, type CharacterId, type CompanionId, type ShareDTO } from '@riverbound/shared';
import { AppError, conflict } from '../utils/errors.ts';
import { signJwt, verifyJwt } from '../utils/jwt.ts';
import { loadOwnedCampaign } from './campaign.service.ts';

/** How long a share link works. A JWT cannot be cancelled early, so this is kept moderate. */
export const SHARE_DAYS = 90;
const PURPOSE = 'riverbound-share';

export async function createShareLink(campaignId: Types.ObjectId, ownerId: Types.ObjectId, secret: string): Promise<{ token: string; expiresAt: string }> {
  const c = await loadOwnedCampaign(campaignId, ownerId);
  if (c.state !== 'completed') throw conflict('NOT_FINISHED', 'Finish your journey first, then share it.');
  const now = Date.now();
  const token = signJwt(
    {
      purpose: PURPOSE,
      name: c.characterName,
      character: c.character,
      score: c.score,
      crew: c.companions,
      perfect: perfectRate(c.stats?.crossingPerfect ?? 0, c.stats?.crossingAnswers ?? 0),
      finishedAt: (c.scoreReachedAt ?? c.updatedAt).toISOString(),
    },
    secret,
    SHARE_DAYS * 86_400,
    now,
  );
  return { token, expiresAt: new Date(now + SHARE_DAYS * 86_400_000).toISOString() };
}

/** Opens a share link. 404 when the token is not ours or was changed, 410 when it has expired. */
export function readShareLink(token: unknown, secret: string): ShareDTO {
  const check = verifyJwt(token, secret);
  if (!check.ok) {
    if (check.reason === 'expired') throw new AppError(410, 'SHARE_EXPIRED', 'This share link has expired.');
    throw new AppError(404, 'SHARE_INVALID', 'This share link is not valid.');
  }
  const c = check.claims;
  const crew = Array.isArray(c.crew) ? c.crew.filter((m): m is CompanionId => (COMPANION_IDS as readonly unknown[]).includes(m)) : [];
  if (c.purpose !== PURPOSE || typeof c.name !== 'string' || typeof c.score !== 'number' || (c.character !== 'female' && c.character !== 'male')) {
    throw new AppError(404, 'SHARE_INVALID', 'This share link is not valid.');
  }
  return {
    explorerName: c.name,
    character: c.character as CharacterId,
    score: c.score,
    crew,
    perfectRate: typeof c.perfect === 'number' ? c.perfect : null,
    finishedAt: typeof c.finishedAt === 'string' ? c.finishedAt : new Date(c.iat * 1000).toISOString(),
    expiresAt: new Date(c.exp * 1000).toISOString(),
  };
}
