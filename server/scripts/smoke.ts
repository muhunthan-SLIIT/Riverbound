// End-to-end check of the earning loop against a RUNNING server and a real MongoDB.
// Usage: start the API (npm run dev:server), then run: npm run smoke
// It creates a throwaway account, so use your development database, not production.
//
// Feeding (rules v2.5) and crossings both need puzzles in the database: run the worker once first (npm run dev:worker).
// To answer crossings correctly, this TEST script looks up the secret counts directly in MongoDB.
// The real browser can never do that: it only talks to the API, which hides the counts.
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import {
  FEED_BONUS_COINS,
  FEED_MIN_UNFED,
  FISH_SALE_PRICE,
  correctAnswer,
  type CampaignDTO,
  type CrossingAnswerResult,
  type CrossingChallengeDTO,
  type FeedingChallengeDTO,
  type HazardAnswerResult,
  type HazardDTO,
  type SwimFinishResult,
} from '@riverbound/shared';
import { connectDatabase, disconnectDatabase } from '../src/config/db.ts';
import { Campaign, Challenge, Content } from '../src/models/index.ts';

const BASE = process.env.SMOKE_API_URL ?? `http://localhost:${process.env.PORT ?? 4000}/api`;
let cookie = '';

type Json = Record<string, unknown>;

async function call(method: string, path: string, body: Json = {}, key = randomUUID()): Promise<{ status: number; data: Json }> {
  const response = await fetch(`${BASE}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key, ...(cookie ? { Cookie: cookie } : {}) },
    body: method === 'GET' ? undefined : JSON.stringify(body),
  });
  const setCookie = response.headers.get('set-cookie');
  if (setCookie) cookie = setCookie.split(';')[0] ?? '';
  return { status: response.status, data: (await response.json()) as Json };
}

function step(name: string) {
  console.log(`• ${name}`);
}

/** Every fish the server says it caught, added up, to check conservation at the end. */
let totalCaught = 0;

/** One catch: the server rolls 1-4 fish (rules v2.4). */
async function catchOnce(campaignId: string, key = randomUUID()): Promise<{ caught: number; campaign: CampaignDTO }> {
  const res = await call('POST', `/campaigns/${campaignId}/fish/catch`, {}, key);
  assert.equal(res.status, 200, JSON.stringify(res.data));
  const caught = res.data.caught as number;
  assert.ok(Number.isInteger(caught) && caught >= 1 && caught <= 4, `catch size ${caught} must be 1-4`);
  return { caught, campaign: res.data.campaign as CampaignDTO };
}

/** Catches until there are at least `n` unfed fish. */
async function catchUntil(campaignId: string, n: number): Promise<CampaignDTO> {
  let campaign = (await call('GET', `/campaigns/${campaignId}`)).data.campaign as CampaignDTO;
  while (campaign.inventory.unfedAvailable < n) {
    const result = await catchOnce(campaignId);
    totalCaught += result.caught;
    campaign = result.campaign;
  }
  return campaign;
}

/**
 * One full earning cycle (rules v2.5): catch up to 12, start feeding, answer correctly, sell the fed fish.
 * The batch size comes from the Fish API puzzle, so the coins earned are 5 + 10 x (fish in the picture).
 */
async function feedOneBatch(campaignId: string): Promise<{ campaign: CampaignDTO; fish: number; earned: number }> {
  const before = await catchUntil(campaignId, FEED_MIN_UNFED);
  const started = await call('POST', `/campaigns/${campaignId}/feeding/start`);
  assert.equal(started.status, 201, JSON.stringify(started.data));
  const challenge = started.data.challenge as FeedingChallengeDTO;
  await checkFeedingPuzzle(challenge, before.inventory.unfedAvailable);
  const question = await realQuestion(challenge.id);
  const fish = question.params.fish;
  const answer = correctAnswer(question);
  const answered = await call('POST', `/challenges/${challenge.id}/answer`, answer as unknown as Json);
  assert.equal(answered.data.result, 'correct', JSON.stringify(answered.data));
  const sold = await call('POST', `/campaigns/${campaignId}/fish/sell`, { quantity: fish });
  assert.equal(sold.status, 200, JSON.stringify(sold.data));
  const campaign = sold.data.campaign as CampaignDTO;
  return { campaign, fish, earned: FEED_BONUS_COINS + fish * FISH_SALE_PRICE };
}

/** TEST ONLY: the stored question with its real counts (the browser gets them hidden while it is open). */
async function realQuestion(challengeId: string) {
  const ch = await Challenge.findById(challengeId).lean();
  assert.ok(ch?.feeding, 'feeding challenge must store its question');
  return ch.feeding;
}

/** TEST ONLY: the feeding question really uses the Fish API puzzle's numbers, and the puzzle is claimed for feeding. */
async function checkFeedingPuzzle(challenge: FeedingChallengeDTO, unfedBefore: number) {
  const ch = await Challenge.findById(challenge.id).lean();
  const content = ch?.content ? await Content.findById(ch.content).lean() : null;
  assert.ok(content, 'feeding challenge must point at a puzzle');
  assert.equal(content.usedFor, 'feeding');
  assert.equal(ch?.feeding?.params.fish, content.fishCount, 'batch size = fish in the picture');
  assert.equal(ch?.feeding?.params.crates, content.chestCount, 'food chests = chests in the picture');
  // 3 Dec 2026: the player counts them in the picture, so the open question must not tell the browser.
  assert.equal(challenge.question.params.fish, null, 'fish count hidden while open');
  assert.equal(challenge.question.params.crates, null, 'chest count hidden while open');
  assert.ok(!challenge.question.text.includes(`${content.fishCount} fish`), 'question text does not say the fish count');
  assert.ok(content.fishCount >= 1 && content.fishCount <= 12 && unfedBefore >= FEED_MIN_UNFED);
  assert.ok(challenge.imageUrl, 'feeding question shows the picture');
  // A picture, not JSON, so fetch it directly (call() reads JSON).
  const img = await fetch(`${BASE}/challenges/${challenge.id}/image`, { headers: { Cookie: cookie } });
  assert.equal(img.status, 200);
  assert.match(img.headers.get('content-type') ?? '', /^image\//);
  await img.arrayBuffer();
}

/** TEST ONLY: reads the hidden counts of a crossing straight from the database. */
async function secretCounts(challengeId: string): Promise<{ fish: number; chests: number }> {
  const ch = await Challenge.findById(challengeId).lean();
  const content = ch ? await Content.findById(ch.content).lean() : null;
  if (!content) throw new Error('crossing content not found');
  // v2.5: a crossing never uses a picture that was shown in a feeding question.
  assert.equal(content.usedFor, 'crossing');
  return { fish: content.fishCount, chests: content.chestCount };
}

async function answerCrossing(challengeId: string, body: Json, key = randomUUID()): Promise<CrossingAnswerResult> {
  const res = await call('POST', `/challenges/${challengeId}/answer`, body, key);
  assert.equal(res.status, 200, JSON.stringify(res.data));
  return res.data as unknown as CrossingAnswerResult;
}

async function nextPicture(campaignId: string): Promise<CrossingChallengeDTO> {
  const res = await call('POST', `/campaigns/${campaignId}/route/next`);
  assert.equal(res.status, 200, JSON.stringify(res.data));
  return res.data.challenge as CrossingChallengeDTO;
}

/** TEST ONLY: set hearts straight in the database, to skip the real 90-second campfire rest (rules v2.11). */
async function setHearts(campaignId: string, hearts: number) {
  await Campaign.updateOne({ _id: campaignId }, { $set: { hearts, rest: null } });
}

async function openDanger(campaignId: string): Promise<HazardDTO> {
  const res = await call('POST', `/campaigns/${campaignId}/hazard`);
  assert.equal(res.status, 201, JSON.stringify(res.data));
  return res.data.hazard as HazardDTO;
}

async function answerDanger(hazardId: string, body: Json): Promise<HazardAnswerResult> {
  const res = await call('POST', `/challenges/${hazardId}/answer`, body);
  assert.equal(res.status, 200, JSON.stringify(res.data));
  return res.data as unknown as HazardAnswerResult;
}

async function earnAndBuy(id: string, campaign: CampaignDTO, items: string[], cost: number): Promise<CampaignDTO> {
  while (campaign.coins < cost) campaign = (await feedOneBatch(id)).campaign;
  for (const itemId of items) {
    const bought = await call('POST', `/campaigns/${id}/buy`, { itemId });
    assert.equal(bought.status, 200, JSON.stringify(bought.data));
    campaign = bought.data.campaign as CampaignDTO;
  }
  return campaign;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Rules v2.10: each level is ONE swim. Shallow Bend is cleared by a self-steered swim (POST /route/finish)
 * with danger checks on the way; Reed Marsh by the skipped-swim path (one counting picture, POST /route/next).
 */
async function crossingTests(id: string, startCampaign: CampaignDTO) {
  let campaign = startCampaign;

  step('earn and buy goggles + outfit (Shallow Bend kit)');
  campaign = await earnAndBuy(id, campaign, ['swimming_goggles', 'swimming_outfit'], 70);
  await setHearts(id, 3);

  step('locked route is refused');
  assert.equal((await call('POST', `/campaigns/${id}/route/start`, { regionId: 'reed_marsh', timed: false, swimFirst: true })).status, 409);

  step('start Shallow Bend: the trip starts with no picture, one swim (v2.10)');
  const startedAt = Date.now();
  const started = await call('POST', `/campaigns/${id}/route/start`, { regionId: 'shallow_bend', timed: false, swimFirst: true });
  assert.equal(started.status, 201, JSON.stringify(started.data));
  assert.equal(started.data.challenge, null);
  campaign = started.data.campaign as CampaignDTO;
  assert.equal(campaign.state, 'crossing');
  assert.equal(campaign.expedition?.encounters, 1);

  step('a finish reported sooner than a real swim is refused (v2.10)');
  const tooSoon = await call('POST', `/campaigns/${id}/route/finish`);
  assert.equal(tooSoon.status, 409);
  assert.equal((tooSoon.data.error as { code: string }).code, 'SWIM_TOO_SHORT');

  step('camp actions are blocked during an expedition');
  assert.equal((await call('POST', `/campaigns/${id}/fish/catch`)).status, 409);

  step('hit a danger: a Fish API check opens, answers stay secret (V2-19)');
  let danger = await openDanger(id);
  assert.equal(danger.solution, null);
  const dangerJson = JSON.stringify(danger);
  assert.ok(!dangerJson.includes('marcconrad') && !dangerJson.includes('sanfoh'));
  const img = await fetch(`${BASE}/challenges/${danger.id}/image`, { headers: { Cookie: cookie } });
  assert.equal(img.status, 200);
  assert.match(img.headers.get('content-type') ?? '', /^image\//);
  assert.ok((await img.arrayBuffer()).byteLength > 100);

  step('the level cannot be finished while a danger check is open');
  assert.equal((await call('POST', `/campaigns/${id}/route/finish`)).status, 409);

  step('wrong danger answer: caught, one heart lost, no coins (v2.7)');
  let counts = await secretCounts(danger.id);
  const caught = await answerDanger(danger.id, { fish: counts.fish + 1, chests: counts.chests });
  assert.equal(caught.result, 'caught');
  assert.equal(caught.heartsLost, 1);
  assert.equal(caught.campaign.hearts, 2);
  assert.equal(caught.campaign.coins, campaign.coins);

  step('right danger answer: escaped, nothing lost');
  danger = await openDanger(id);
  counts = await secretCounts(danger.id);
  const escaped = await answerDanger(danger.id, counts);
  assert.equal(escaped.result, 'escaped');
  assert.equal(escaped.campaign.hearts, 2);

  step('reach the end steering yourself: level cleared with no picture (v2.10)');
  const wait = 12_500 - (Date.now() - startedAt);
  if (wait > 0) await sleep(wait);
  const coinsBefore = escaped.campaign.coins;
  const scoreBefore = escaped.campaign.score;
  const finishKey = randomUUID();
  const fin = await call('POST', `/campaigns/${id}/route/finish`, {}, finishKey);
  assert.equal(fin.status, 200, JSON.stringify(fin.data));
  const finish = fin.data as unknown as SwimFinishResult;
  assert.equal(finish.coinsAwarded, 40);
  assert.equal(finish.pointsAwarded, 100);
  assert.deepEqual(finish.regionCleared, { regionId: 'shallow_bend', companion: 'mira', bonusPoints: 100 });
  campaign = finish.campaign;
  assert.equal(campaign.state, 'at_camp');
  assert.equal(campaign.coins, coinsBefore + 40);
  assert.equal(campaign.score, scoreBefore + 100 + 100);
  assert.deepEqual(campaign.regionsCleared, ['shallow_bend']);
  assert.deepEqual(campaign.companions, ['mira']);
  assert.equal(campaign.coins, campaign.totals.saleIncome + campaign.totals.feedingBonus + campaign.totals.crossingLoot - campaign.totals.spent);

  step('replaying the finish pays nothing extra (V2-15)');
  const replay = await call('POST', `/campaigns/${id}/route/finish`, {}, finishKey);
  assert.deepEqual(replay.data, fin.data);

  step('region summary is saved once for the Region Complete page');
  assert.equal(campaign.regionResults.length, 1);
  const summary = campaign.regionResults[0]!;
  assert.deepEqual(summary.crossings.map((x) => [x.index, x.result]), [[0, 'swim']]);
  assert.equal(summary.heartsRemaining, 2);
  assert.equal(summary.bonusPoints, 100);
  assert.equal(summary.walletAfter, campaign.coins);

  step('a cleared route cannot be started again');
  assert.equal((await call('POST', `/campaigns/${id}/route/start`, { regionId: 'shallow_bend', timed: false, swimFirst: true })).status, 409);

  step('leaderboard lists finished players only, with public data only');
  const board = await call('GET', '/leaderboard');
  assert.equal(board.status, 200);
  assert.equal((board.data as { you: unknown }).you, null);
  const boardJson = JSON.stringify(board.data);
  assert.ok(!boardJson.includes('@') && !boardJson.includes(id), 'no email or campaign ID on the leaderboard');

  step('earn and buy the life jacket (Reed Marsh)');
  campaign = await earnAndBuy(id, campaign, ['life_jacket'], 60);

  step('Reed Marsh, swim skipped: one counting picture instead (v2.10)');
  let trip = await call('POST', `/campaigns/${id}/route/start`, { regionId: 'reed_marsh', timed: false, swimFirst: true });
  assert.equal(trip.status, 201, JSON.stringify(trip.data));
  assert.equal((trip.data.campaign as CampaignDTO).hearts, 2, 'a trip keeps the hearts you have (v2.8)');
  let pic = await nextPicture(id);
  assert.equal(pic.solution, null);
  assert.equal((await call('POST', `/challenges/${pic.id}/answer`, { timeout: true })).status, 409, 'no timeout claim when untimed');

  step('2 wrong answers -> out of hearts -> failed, everything kept (V2-14, V2-22)');
  const coinsBeforeFail = campaign.coins;
  for (let i = 0; i < 2; i += 1) {
    counts = await secretCounts(pic.id);
    const r = await answerCrossing(pic.id, { fish: counts.fish + 1, chests: counts.chests + 1 });
    assert.equal(r.result, 'incorrect');
    assert.equal(r.coinsAwarded, 0);
    assert.equal(r.campaign.hearts, 1 - i);
    if (i === 0) pic = await nextPicture(id);
    else assert.equal(r.campaign.state, 'failed');
  }
  campaign = (await call('POST', `/campaigns/${id}/return-to-camp`)).data.campaign as CampaignDTO;
  assert.equal(campaign.state, 'at_camp');
  assert.equal(campaign.coins, coinsBeforeFail);

  step('no hearts: a new trip is refused until you rest (v2.8)');
  assert.equal((await call('POST', `/campaigns/${id}/route/start`, { regionId: 'reed_marsh', timed: false, swimFirst: true })).status, 409);
  await setHearts(id, 3);

  step('one count right with 3 hearts: half loot, 50 points, one heart lost, level cleared (V2-12)');
  trip = await call('POST', `/campaigns/${id}/route/start`, { regionId: 'reed_marsh', timed: false, swimFirst: true });
  assert.equal(trip.status, 201, JSON.stringify(trip.data));
  pic = await nextPicture(id);
  counts = await secretCounts(pic.id);
  const partial = await answerCrossing(pic.id, { fish: counts.fish, chests: counts.chests + 1 });
  assert.equal(partial.result, 'partial');
  assert.equal(partial.coinsAwarded, Math.floor((counts.chests * 10) / 2));
  assert.equal(partial.pointsAwarded, 50);
  assert.equal(partial.campaign.hearts, 2);
  assert.deepEqual(partial.regionCleared, { regionId: 'reed_marsh', companion: 'jonah', bonusPoints: 100 });
  campaign = partial.campaign;
  assert.deepEqual(campaign.companions, ['mira', 'jonah']);

  step('companions cannot be used at camp');
  assert.equal((await call('POST', `/campaigns/${id}/companions/mira/use`)).status, 409);
  assert.equal((await call('POST', `/campaigns/${id}/companions/jonah/use`)).status, 409);
  return campaign;
}

async function main() {
  step(`API: ${BASE}`);
  assert.equal((await call('GET', '/health')).status, 200);

  step('register a test player');
  const email = `smoke-${Date.now()}@example.test`;
  const reg = await call('POST', '/auth/register', { explorerName: 'Smoke Tester', email, password: 'river1234', confirmPassword: 'river1234' });
  assert.equal(reg.status, 201, JSON.stringify(reg.data));

  step('create a campaign (V2-01: 0 coins, 0 fish, 3 hearts)');
  const created = await call('POST', '/campaigns', { character: 'female' });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  let campaign = created.data.campaign as CampaignDTO;
  assert.equal(campaign.coins, 0);
  assert.equal(campaign.hearts, 3);
  assert.equal(campaign.characterName, 'Alex');
  const id = campaign.id;

  step('second unfinished campaign is refused (V2-25)');
  assert.equal((await call('POST', '/campaigns', { character: 'male' })).status, 409);

  step('a catch gives 1-4 fish; repeating the same key gives the same result once (V2-02)');
  const key = randomUUID();
  const first = await catchOnce(id, key);
  const again = await catchOnce(id, key);
  assert.equal(again.caught, first.caught, 'a retry must not roll again');
  totalCaught += first.caught;
  campaign = (await call('GET', `/campaigns/${id}`)).data.campaign as CampaignDTO;
  assert.equal(campaign.inventory.unfedAvailable, first.caught);

  step('feeding with fewer than 12 fish is refused (v2.5, V2-03)');
  await catchUntil(id, 1);
  campaign = (await call('GET', `/campaigns/${id}`)).data.campaign as CampaignDTO;
  if (campaign.inventory.unfedAvailable < FEED_MIN_UNFED) {
    const refused = await call('POST', `/campaigns/${id}/feeding/start`);
    assert.equal(refused.status, 409);
    assert.equal((refused.data.error as { code: string }).code, 'NOT_ENOUGH_FISH');
  }

  step('selling unfed fish is refused (V2-08)');
  assert.equal((await call('POST', `/campaigns/${id}/fish/sell`, { quantity: 1 })).status, 409);

  step('buying the compass before the map is refused');
  assert.equal((await call('POST', `/campaigns/${id}/buy`, { itemId: 'compass' })).status, 409);

  step('cycle 1: catch 12, feed the picture\'s fish, sell -> 5 + 10 x fish coins (V2-09)');
  let cycle = await feedOneBatch(id);
  assert.equal(cycle.campaign.coins, cycle.earned);
  campaign = cycle.campaign;
  while (campaign.coins < 30) {
    const coinsBefore = campaign.coins;
    cycle = await feedOneBatch(id);
    assert.equal(cycle.campaign.coins, coinsBefore + cycle.earned);
    campaign = cycle.campaign;
  }

  step('buy the map (V2-10)');
  const coinsBeforeMap = campaign.coins;
  campaign = (await call('POST', `/campaigns/${id}/buy`, { itemId: 'river_map' })).data.campaign as CampaignDTO;
  assert.equal(campaign.coins, coinsBeforeMap - 30);

  step('wrong feeding answer keeps the fish reserved and costs one heart (V2-06, rules v2.9)');
  await catchUntil(id, FEED_MIN_UNFED);
  const started = await call('POST', `/campaigns/${id}/feeding/start`);
  const challenge = started.data.challenge as FeedingChallengeDTO;
  const realQ = await realQuestion(challenge.id);
  const batchFish = realQ.params.fish;
  const wrongBody = challenge.question.answerKind === 'boolean' ? { value: !(correctAnswer(realQ) as { value: boolean }).value } : challenge.question.answerKind === 'number' ? { value: 9999 } : { quotient: 9999, remainder: 0 };
  const wrong = await call('POST', `/challenges/${challenge.id}/answer`, wrongBody);
  assert.equal(wrong.data.result, 'wrong');
  assert.ok(Array.isArray(wrong.data.workedSolution));
  campaign = wrong.data.campaign as CampaignDTO;
  assert.equal(campaign.inventory.unfedReserved, batchFish);
  assert.equal(campaign.hearts, 2);

  step('a new question for the same batch keeps the same picture and fish (v2.5)');
  const retried = await call('POST', `/feeding-batches/${challenge.batchId}/retry`);
  assert.equal(retried.status, 200, JSON.stringify(retried.data));
  const retryChallenge = retried.data.challenge as FeedingChallengeDTO;
  assert.notEqual(retryChallenge.id, challenge.id);
  const retryQ = await realQuestion(retryChallenge.id);
  assert.equal(retryQ.params.fish, batchFish);
  assert.equal(retryQ.params.crates, realQ.params.crates);

  step('cancel releases the batch\'s fish once (V2-07)');
  const unfedBeforeCancel = campaign.inventory.unfedAvailable;
  const cancelled = await call('POST', `/feeding-batches/${challenge.batchId}/cancel`);
  campaign = cancelled.data.campaign as CampaignDTO;
  assert.equal(campaign.inventory.unfedReserved, 0);
  assert.equal(campaign.inventory.unfedAvailable, unfedBeforeCancel + batchFish);
  assert.equal((await call('POST', `/feeding-batches/${challenge.batchId}/cancel`)).status, 409);

  step('earn and buy the compass (V2-10)');
  while (campaign.coins < 40) campaign = (await feedOneBatch(id)).campaign;
  const coinsBeforeCompass = campaign.coins;
  campaign = (await call('POST', `/campaigns/${id}/buy`, { itemId: 'compass' })).data.campaign as CampaignDTO;
  assert.equal(campaign.coins, coinsBeforeCompass - 40);

  step('fish conservation: caught = unfed + reserved + fed + sold');
  const inv = campaign.inventory;
  // Random catches (1-4 each): the server's total must equal what it told us, catch by catch.
  assert.equal(campaign.totals.fishCaught, totalCaught);
  assert.equal(inv.unfedAvailable + inv.unfedReserved + inv.fedAvailable + campaign.totals.fishSold, campaign.totals.fishCaught);

  campaign = await crossingTests(id, campaign);

  step('abandon archives the campaign and allows a new one');
  assert.equal((await call('POST', `/campaigns/${id}/abandon`, { confirm: true })).status, 200);
  assert.equal((await call('POST', '/campaigns', { character: 'male' })).status, 201);

  step('sign out ends the session');
  await call('POST', '/auth/logout');
  assert.equal((await call('GET', '/auth/session')).status, 401);

  console.log('\nSMOKE TEST PASSED');
}

const uri = process.env.MONGODB_URI;
if (!uri) {
  console.error('SMOKE TEST needs MONGODB_URI in server/.env');
  process.exit(1);
}
await connectDatabase(uri, process.env.MONGODB_DB_NAME ?? 'riverbound');
try {
  await main();
} catch (error: unknown) {
  console.error('\nSMOKE TEST FAILED:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await disconnectDatabase();
}
