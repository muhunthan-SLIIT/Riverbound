// Reads settings from environment variables (server/.env). Secrets stay on the server only.
import { randomBytes } from 'node:crypto';

export type Env = {
  mongodbUri: string;
  mongodbDbName: string;
  port: number;
  appOrigin: string;
  isProduction: boolean;
  sessionDays: number;
  /** Signs share-link JWTs (services/share.service.ts). Required in production. */
  shareTokenSecret: string;
  /** Google sign-in. null when GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET are not set (the button is then disabled). */
  google: { clientId: string; clientSecret: string; redirectUri: string } | null;
};

function required(name: string): string {
  const value = process.env[name];
  if (!value || value.includes('<')) {
    throw new Error(`Missing environment variable ${name}. Copy server/.env.example to server/.env and fill it in.`);
  }
  return value;
}

function optional(name: string): string | null {
  const value = process.env[name]?.trim();
  return value && !value.includes('<') ? value : null;
}

/**
 * The share-link secret. In development a random one is made if none is set (share links then stop working
 * when the server restarts). In production it must be set, so links keep working.
 */
function shareSecret(isProduction: boolean): string {
  const value = optional('SHARE_TOKEN_SECRET');
  if (value && value.length >= 32) return value;
  if (isProduction) throw new Error('SHARE_TOKEN_SECRET must be set (at least 32 characters) in production.');
  if (value) console.warn('SHARE_TOKEN_SECRET is shorter than 32 characters; using a temporary random secret instead.');
  else console.warn('SHARE_TOKEN_SECRET is not set; share links will stop working when the server restarts.');
  return randomBytes(32).toString('hex');
}

export function loadEnv(): Env {
  const appOrigin = process.env.APP_ORIGIN ?? 'http://localhost:5173';
  const googleClientId = optional('GOOGLE_CLIENT_ID');
  const googleClientSecret = optional('GOOGLE_CLIENT_SECRET');
  return {
    mongodbUri: required('MONGODB_URI'),
    mongodbDbName: process.env.MONGODB_DB_NAME ?? 'riverbound',
    port: Number(process.env.PORT ?? 4000),
    appOrigin,
    isProduction: process.env.NODE_ENV === 'production',
    sessionDays: Number(process.env.SESSION_DAYS ?? 7),
    shareTokenSecret: shareSecret(process.env.NODE_ENV === 'production'),
    google:
      googleClientId && googleClientSecret
        ? {
            clientId: googleClientId,
            clientSecret: googleClientSecret,
            // Google sends the player back here. It goes through the React app's address, so the
            // cookies belong to the app (Vite forwards /api to this server in development).
            redirectUri: optional('GOOGLE_REDIRECT_URI') ?? `${appOrigin}/api/auth/google/callback`,
          }
        : null,
  };
}
