// Danger checks (rules v2.6, 2 Dec 2026). During the river swim between crossings, hitting a danger
// (rock, crocodile, log, whirlpool) asks the server for a quick Fish API counting picture.
//   both counts right -> escape, nothing lost
//   anything else     -> 1 heart lost; at 0 hearts the expedition ends (coins, fish, gear, crew are kept)
// Never pays coins or points: the browser reports the hit, and a hit can only ever cost the player,
// so reporting extra hits earns nothing. Every hit opens a check (v2.7); hazardsThisLeg only counts
// them for the record and resets when the next crossing is issued. The open check is kept on the expedition (expedition.hazardId),
// not as the campaign's active crossing, so the crossing pages are not disturbed.
import type { ClientSession, Types } from 'mongoose';
import {
  getRegion,
  parseCrossingAnswer,
  resolveHazard,
  type HazardAnswerResult,
  type HazardStart,
} from '@riverbound/shared';
import { gameEvents } from '../events/gameEvents.ts';
import { Challenge, Content, type ChallengeDoc } from '../models/index.ts';
import { AppError, badRequest, conflict, notFound } from '../utils/errors.ts';
import { looksLikeImage } from '../utils/image.ts';
import { runAction } from './action.service.ts';
import { loadOwnedCampaign } from './campaign.service.ts';
import { claimPuzzle } from './content.service.ts';
import { crossingSeconds } from './crossing.service.ts';
import { toCampaignDTO, toHazardDTO } from './dto.ts';

/** Extra seconds allowed for network delay before a timed answer counts as late (same as crossings). */
const DEADLINE_GRACE_MS = 2000;

type Clock = () => Date;
const systemClock: Clock = () => new Date();

async function loadCounts(ch: ChallengeDoc, session?: ClientSession) {
  const content = await Content.findById(ch.content).select('fishCount chestCount').session(session ?? null);
  if (!content) throw new AppError(503, 'CONTENT_MISSING', 'This river picture is no longer available.');
  return content;
}

async function loadOwnedHazard(challengeId: Types.ObjectId, ownerId: Types.ObjectId, session?: ClientSession): Promise<ChallengeDoc> {
  const ch = await Challenge.findOne({ _id: challengeId, owner: ownerId, type: 'hazard' }).session(session ?? null);
  if (!ch) throw notFound();
  return ch;
}

/** POST /api/campaigns/:id/hazard — the swimmer hit a danger: open a danger check (or return the open one). */
export async function startHazard(campaignId: Types.ObjectId, ownerId: Types.ObjectId, key: string, clock: Clock = systemClock): Promise<HazardStart> {
  return runAction({ ownerId, key, operation: 'hazard.start', payload: { campaignId: campaignId.toString() } }, async (session) => {
    const c = await loadOwnedCampaign(campaignId, ownerId, session);
    const exp = c.expedition;
    if (c.state !== 'crossing' || !exp) throw conflict('NO_EXPEDITION', 'You are not on an expedition.');

    // Already open (a refresh or a repeated request): give the same one back.
    if (exp.hazardId) {
      const open = await Challenge.findById(exp.hazardId).session(session);
      if (open && open.status === 'open') return { hazard: toHazardDTO(open, await loadCounts(open, session)), campaign: toCampaignDTO(c) };
    }
    // Only while swimming between crossings: never while a crossing picture is open.
    if (c.activeChallengeId) {
      const active = await Challenge.findById(c.activeChallengeId).select('status').session(session);
      if (active?.status === 'open') throw conflict('CROSSING_OPEN', 'Finish the open crossing first.');
    }

    const region = getRegion(exp.regionId);
    const content = await claimPuzzle({ campaignId: c._id, use: 'crossing', fishMax: region.fishMax, chestMax: region.chestMax, session });
    if (!content) throw new AppError(503, 'NO_PUZZLES', 'River puzzles are still being prepared. Keep swimming.');

    const now = clock();
    const [ch] = await Challenge.create(
      [
        {
          campaign: c._id,
          owner: c.owner,
          type: 'hazard',
          content: content._id,
          region: exp.regionId,
          encounterIndex: exp.encounterIndex,
          timed: exp.timed,
          deadline: exp.timed ? new Date(now.getTime() + crossingSeconds(region.timerSeconds, exp.weather) * 1000) : null,
        },
      ],
      { session },
    );
    if (!ch) throw new Error('Danger check was not created');
    exp.hazardsThisLeg = (exp.hazardsThisLeg ?? 0) + 1;
    exp.hazardId = ch._id;
    await c.save({ session });
    return { hazard: toHazardDTO(ch, content), campaign: toCampaignDTO(c) };
  });
}

/** GET /api/challenges/:id for a danger check. */
export async function getHazard(challengeId: Types.ObjectId, ownerId: Types.ObjectId) {
  const ch = await loadOwnedHazard(challengeId, ownerId);
  return toHazardDTO(ch, await loadCounts(ch));
}

/** POST /api/challenges/:id/answer for a danger check: both counts together, or { timeout: true }. */
export async function answerHazard(challengeId: Types.ObjectId, ownerId: Types.ObjectId, key: string, body: unknown, clock: Clock = systemClock): Promise<HazardAnswerResult> {
  const isTimeout = typeof body === 'object' && body !== null && (body as { timeout?: unknown }).timeout === true;
  const answer = isTimeout ? null : parseCrossingAnswer(body);
  if (!isTimeout && !answer) throw badRequest('Enter two whole numbers from 0 to 99.');

  return runAction({ ownerId, key, operation: 'hazard.answer', payload: { challengeId: challengeId.toString(), body } }, async (session) => {
    const ch = await loadOwnedHazard(challengeId, ownerId, session);
    if (ch.status !== 'open') throw conflict('ALREADY_ANSWERED', 'This danger check was already answered.');
    const c = await loadOwnedCampaign(ch.campaign, ownerId, session);
    const exp = c.expedition;
    if (c.state !== 'crossing' || !exp || !exp.hazardId?.equals(ch._id)) throw conflict('NOT_ACTIVE', 'This danger check is no longer active.');
    const content = await loadCounts(ch, session);

    const now = clock();
    const expired = ch.deadline !== null && now.getTime() > ch.deadline.getTime() + DEADLINE_GRACE_MS;
    if (isTimeout && !expired) throw conflict('NOT_EXPIRED', 'There is still time left on this danger check.');

    const outcome = resolveHazard({
      fishAnswer: answer?.fish ?? null,
      chestAnswer: answer?.chests ?? null,
      fishCount: content.fishCount,
      chestCount: content.chestCount,
      heartsBefore: c.hearts,
      expired,
    });
    const heartsLost = c.hearts - outcome.heartsAfter;
    c.hearts = outcome.heartsAfter;
    ch.status = outcome.category === 'escaped' ? 'correct' : outcome.category === 'timeout' ? 'timeout' : 'wrong';
    ch.submitted = answer ?? { timeout: true };
    ch.resolvedAt = now;
    exp.hazardId = null;
    if (outcome.failed) c.state = 'failed'; // out of hearts: the trip ends, everything earned is kept

    await ch.save({ session });
    await c.save({ session });
    return {
      result: outcome.category,
      heartsLost,
      failed: outcome.failed,
      solution: { fish: content.fishCount, chests: content.chestCount },
      hazard: toHazardDTO(ch, content),
      campaign: toCampaignDTO(c),
    };
  }, (r) => {
    // Domain events, published after the save (Observer pattern: listeners in events/listeners.ts).
    const base = { ownerId: ownerId.toString(), campaignId: r.campaign.id, regionId: r.hazard.regionId };
    gameEvents.emit('hazard.answered', { ...base, result: r.result, heartsLost: r.heartsLost });
    if (r.failed) gameEvents.emit('expedition.failed', { ...base, cause: 'hazard' });
  });
}

/**
 * The danger check's picture is really broken on the server: close it with no penalty (the swim goes on).
 * As with crossings, a browser saying "it didn't load" is not enough if the stored picture is fine.
 */
export async function skipBrokenHazard(challengeId: Types.ObjectId, ownerId: Types.ObjectId, key: string, clock: Clock = systemClock) {
  return runAction({ ownerId, key, operation: 'hazard.replace', payload: { challengeId: challengeId.toString() } }, async (session) => {
    const ch = await loadOwnedHazard(challengeId, ownerId, session);
    if (ch.status !== 'open') throw conflict('ALREADY_ANSWERED', 'This danger check was already answered.');
    const c = await loadOwnedCampaign(ch.campaign, ownerId, session);
    const content = await Content.findById(ch.content).session(session);
    if (content && content.status === 'ready' && looksLikeImage(content.image, content.imageType)) {
      throw conflict('CONTENT_OK', 'The picture is fine on our side. Check your connection and reload the page.');
    }
    if (content) {
      content.status = 'quarantined';
      content.note = 'Failed image check during play';
      await content.save({ session });
    }
    ch.status = 'cancelled';
    ch.resolvedAt = clock();
    if (c.expedition?.hazardId?.equals(ch._id)) c.expedition.hazardId = null;
    await ch.save({ session });
    await c.save({ session });
    return { hazard: toHazardDTO(ch, content ?? { fishCount: 0, chestCount: 0 }), campaign: toCampaignDTO(c) };
  });
}
