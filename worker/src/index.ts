// The Riverbound worker: a SEPARATE program from the API server.
// It talks to the external APIs (Fish API, Freesound, Open-Meteo weather) on a schedule and stores results in MongoDB.
// If the worker stops, the game keeps working with the puzzles and sounds already saved.
import cron from 'node-cron';
import { connectDatabase, disconnectDatabase } from '@riverbound/server/db';
import '@riverbound/server/models';
import { releaseAllLeases, runJob } from './jobs/lease.ts';
import { cleanupGuests } from './jobs/cleanupGuests.ts';
import { ensureLocalScenes } from './jobs/localScenes.ts';
import { refillPuzzles } from './jobs/refillPuzzles.ts';
import { refreshSounds } from './jobs/refreshSounds.ts';
import { refreshWeather } from './jobs/refreshWeather.ts';
import { OPEN_METEO_URL } from './providers/weatherApi.ts';

function env(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (!value || value.includes('<')) throw new Error(`Missing environment variable ${name}. Copy worker/.env.example to worker/.env.`);
  return value;
}

async function main(): Promise<void> {
  const settings = {
    mongodbUri: env('MONGODB_URI'),
    dbName: env('MONGODB_DB_NAME', 'riverbound'),
    fishApiUrl: env('FISH_API_URL', 'https://marcconrad.com/uob/fish/api.php'),
    poolSize: Number(env('PUZZLE_POOL_SIZE', '40')),
    puzzleCron: env('PUZZLE_CRON', '*/10 * * * *'),
    soundCron: env('SOUND_CRON', '0 3 * * *'),
    weatherUrl: env('WEATHER_API_URL', OPEN_METEO_URL),
    weatherCron: env('WEATHER_CRON', '*/30 * * * *'),
    guestCron: env('GUEST_CLEANUP_CRON', '20 4 * * *'), // once a day: remove guests whose session has ended
    timezone: env('WORKER_TIMEZONE', 'Asia/Colombo'),
    freesoundKey: process.env.FREESOUND_API_KEY || undefined,
  };

  await connectDatabase(settings.mongodbUri, settings.dbName);
  console.log('Worker connected to MongoDB.');

  const puzzles = () =>
    runJob('refill-puzzles', 10 * 60_000, () =>
      refillPuzzles({ baseUrl: settings.fishApiUrl, targetPoolSize: settings.poolSize, maxPerRun: 10, maxRetries: 3 }),
    );
  const sounds = () => runJob('refresh-sounds', 5 * 60_000, () => refreshSounds(settings.freesoundKey));
  const weather = () => runJob('refresh-weather', 5 * 60_000, () => refreshWeather(settings.weatherUrl));
  const guests = () => runJob('cleanup-guests', 10 * 60_000, () => cleanupGuests());

  // On start-up fill the pools. Locally drawn fallback scenes are only made when LOCAL_FALLBACK_SCENES=on
  // (off by default: players only ever see Fish API pictures, 2 Dec 2026).
  if (process.env.LOCAL_FALLBACK_SCENES === 'on') await runJob('local-scenes', 60_000, () => ensureLocalScenes(24));
  await puzzles();
  await sounds();
  await weather();

  cron.schedule(settings.puzzleCron, puzzles, { timezone: settings.timezone });
  cron.schedule(settings.soundCron, sounds, { timezone: settings.timezone });
  cron.schedule(settings.weatherCron, weather, { timezone: settings.timezone });
  cron.schedule(settings.guestCron, guests, { timezone: settings.timezone });
  console.log(
    `Worker scheduled: puzzles "${settings.puzzleCron}", sounds "${settings.soundCron}", weather "${settings.weatherCron}", guest clean-up "${settings.guestCron}" (${settings.timezone}).`,
  );

  const shutdown = async () => {
    await releaseAllLeases().catch(() => undefined); // never block shutdown on this
    await disconnectDatabase();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((error: unknown) => {
  console.error('Worker failed to start:', error instanceof Error ? error.message : error);
  process.exit(1);
});
