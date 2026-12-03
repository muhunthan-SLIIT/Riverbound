// Helpers for the browser test.
//
// TEST ONLY: to answer a counting picture the test reads the secret counts straight from MongoDB, like the
// smoke test does. A real browser can never do this: the API never sends unanswered counts.
import type { Page } from '@playwright/test';
import mongoose from 'mongoose';
import { correctAnswer, type FeedingQuestion } from '../shared/src/rules/feeding.ts';

try {
  process.loadEnvFile('server/.env'); // MONGODB_URI and MONGODB_DB_NAME, never printed
} catch {
  // Already set in the environment.
}

let connected: Promise<typeof mongoose> | null = null;
function db() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('The browser test needs MONGODB_URI (server/.env) to read the test answers.');
  connected ??= mongoose.connect(uri, { dbName: process.env.MONGODB_DB_NAME ?? 'riverbound' });
  return connected.then((m) => m.connection.db!);
}

export async function closeDb(): Promise<void> {
  if (connected) await mongoose.disconnect();
  connected = null;
}

const oid = (id: string) => new mongoose.Types.ObjectId(id);

/** TEST ONLY: the fish and chest counts behind a crossing or danger picture. */
export async function secretCounts(challengeId: string): Promise<{ fish: number; chests: number }> {
  const d = await db();
  const ch = await d.collection('challenges').findOne({ _id: oid(challengeId) });
  const content = ch ? await d.collection('contents').findOne({ _id: ch.content }) : null;
  if (!content) throw new Error(`No puzzle for challenge ${challengeId}`);
  return { fish: content.fishCount as number, chests: content.chestCount as number };
}

/** TEST ONLY: the stored feeding question, with its real counts. */
export async function feedingQuestion(challengeId: string): Promise<FeedingQuestion> {
  const d = await db();
  const ch = await d.collection('challenges').findOne({ _id: oid(challengeId) });
  if (!ch?.feeding) throw new Error(`No feeding question for ${challengeId}`);
  return ch.feeding as FeedingQuestion;
}

export { correctAnswer };

type ApiResult = { status: number; data: Record<string, any> };

/**
 * Calls the API from inside the page, so it uses the player's own session cookie and Origin, exactly
 * like the game's buttons do. Used to speed up the coin grind; the important screens are clicked for real.
 */
export async function api(page: Page, method: string, path: string, body: unknown = {}): Promise<ApiResult> {
  return page.evaluate(
    async ({ method, path, body }) => {
      const res = await fetch(`/api${path}`, {
        method,
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
        body: method === 'GET' ? undefined : JSON.stringify(body),
      });
      return { status: res.status, data: await res.json() };
    },
    { method, path, body },
  );
}

/** One earning cycle through the API: catch to 12, feed (answer from the database), sell the fed fish. */
export async function earnOnce(page: Page, campaignId: string): Promise<number> {
  let c = (await api(page, 'GET', `/campaigns/${campaignId}`)).data.campaign;
  while (c.inventory.unfedAvailable < 12) c = (await api(page, 'POST', `/campaigns/${campaignId}/fish/catch`)).data.campaign;
  const started = await api(page, 'POST', `/campaigns/${campaignId}/feeding/start`);
  if (started.status !== 201) throw new Error(`feeding/start ${started.status}: ${JSON.stringify(started.data)}`);
  const ch = started.data.challenge;
  const answer = correctAnswer(await feedingQuestion(ch.id));
  const res = await api(page, 'POST', `/challenges/${ch.id}/answer`, answer);
  if (res.data.result !== 'correct') throw new Error(`feeding answer was ${res.data.result}`);
  const fed = res.data.campaign.inventory.fedAvailable as number;
  const sold = await api(page, 'POST', `/campaigns/${campaignId}/fish/sell`, { quantity: fed });
  return sold.data.campaign.coins as number;
}

export async function earnUntil(page: Page, campaignId: string, coins: number): Promise<void> {
  let now = (await api(page, 'GET', `/campaigns/${campaignId}`)).data.campaign.coins as number;
  while (now < coins) now = await earnOnce(page, campaignId);
}

export async function buy(page: Page, campaignId: string, itemId: string): Promise<void> {
  const res = await api(page, 'POST', `/campaigns/${campaignId}/buy`, { itemId });
  if (res.status !== 200) throw new Error(`buy ${itemId}: ${res.status} ${JSON.stringify(res.data)}`);
}
