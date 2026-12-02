// JSON Web Tokens (RFC 7519), signed with HMAC-SHA256 ("HS256"), using only Node's built-in crypto module.
// Used for public share links (services/share.service.ts), NOT for signing in: a JWT stays valid until it
// expires and cannot be revoked early, whereas a server session is deleted the moment the player signs out.
//
// A JWT is three base64url parts: header.payload.signature. Anyone can READ the payload, so it must never
// hold private data; only the server (which knows the secret) can make a valid signature, so nobody can
// CHANGE the payload without the signature check failing.
import { createHmac, timingSafeEqual } from 'node:crypto';

export type JwtClaims = Record<string, unknown> & { iat: number; exp: number };
export type JwtCheck = { ok: true; claims: JwtClaims } | { ok: false; reason: 'malformed' | 'bad_signature' | 'expired' };

const HEADER = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
const MAX_TOKEN_LENGTH = 4096;

function sign(data: string, secret: string): Buffer {
  return createHmac('sha256', secret).update(data).digest();
}

function decodeJson(part: string): unknown {
  try {
    return JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as unknown;
  } catch {
    return null;
  }
}

/** Makes a signed token that expires ttlSeconds from now. iat/exp are seconds since 1970 (as RFC 7519 says). */
export function signJwt(claims: Record<string, unknown>, secret: string, ttlSeconds: number, now: number = Date.now()): string {
  const iat = Math.floor(now / 1000);
  const payload = Buffer.from(JSON.stringify({ ...claims, iat, exp: iat + ttlSeconds })).toString('base64url');
  return `${HEADER}.${payload}.${sign(`${HEADER}.${payload}`, secret).toString('base64url')}`;
}

/** Checks the format, the algorithm, the signature (in constant time) and the expiry date, in that order. */
export function verifyJwt(token: unknown, secret: string, now: number = Date.now()): JwtCheck {
  if (typeof token !== 'string' || token.length > MAX_TOKEN_LENGTH) return { ok: false, reason: 'malformed' };
  const parts = token.split('.');
  if (parts.length !== 3) return { ok: false, reason: 'malformed' };
  const [header, payload, signature] = parts as [string, string, string];

  // Only HS256 is accepted. This blocks the well-known "alg": "none" trick (an unsigned token).
  const head = decodeJson(header) as { alg?: unknown; typ?: unknown } | null;
  if (!head || head.alg !== 'HS256' || head.typ !== 'JWT') return { ok: false, reason: 'malformed' };

  const expected = sign(`${header}.${payload}`, secret);
  const given = Buffer.from(signature, 'base64url');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return { ok: false, reason: 'bad_signature' };

  const claims = decodeJson(payload) as JwtClaims | null;
  if (!claims || typeof claims !== 'object' || typeof claims.exp !== 'number' || typeof claims.iat !== 'number') return { ok: false, reason: 'malformed' };
  if (claims.exp * 1000 <= now) return { ok: false, reason: 'expired' };
  return { ok: true, claims };
}
