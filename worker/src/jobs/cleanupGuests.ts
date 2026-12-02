// Guest clean-up (3 Dec 2026). A guest account has no email or password, so once it has no live session
// (the guest signed out, or GUEST_SESSION_DAYS passed) nobody can ever sign in to it again. This job
// deletes such accounts together with everything that belongs to them, so the database does not fill
// up with abandoned guest journeys. Registered players are never touched.
import { ActionLog, Campaign, Challenge, FeedingBatch, Session, User } from '@riverbound/server/models';

/** Guests younger than this are kept, so a guest who is just starting is never removed by a race. */
const MIN_AGE_MS = 60 * 60_000;
const BATCH = 200;

export async function cleanupGuests(now: Date = new Date()): Promise<{ added: number; message: string }> {
  const liveOwners = new Set(
    ((await Session.distinct('user', { expiresAt: { $gt: now } })) as { toString(): string }[]).map((id) => id.toString()),
  );
  const candidates = await User.find({ isGuest: true, createdAt: { $lt: new Date(now.getTime() - MIN_AGE_MS) } })
    .select('_id')
    .limit(BATCH * 5)
    .lean();
  const ended = candidates.map((u) => u._id).filter((id) => !liveOwners.has(id.toString())).slice(0, BATCH);
  if (ended.length === 0) return { added: 0, message: 'no ended guests' };

  const owner = { owner: { $in: ended } };
  const [challenges, batches, actions, campaigns] = await Promise.all([
    Challenge.deleteMany(owner),
    FeedingBatch.deleteMany(owner),
    ActionLog.deleteMany(owner),
    Campaign.deleteMany(owner),
  ]);
  await Session.deleteMany({ user: { $in: ended } });
  // isGuest: true again here, in case a guest saved their progress while this job was running.
  const users = await User.deleteMany({ _id: { $in: ended }, isGuest: true });
  const message = `removed ${users.deletedCount} ended guests (${campaigns.deletedCount} journeys, ${challenges.deletedCount} challenges, ${batches.deletedCount} batches, ${actions.deletedCount} action logs)`;
  return { added: 0, message };
}
