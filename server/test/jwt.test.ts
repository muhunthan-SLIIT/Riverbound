// JWT (HS256) for share links: a valid token opens, and every kind of forgery or old token is refused.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { signJwt, verifyJwt } from '../src/utils/jwt.ts';

const SECRET = 'test-secret-that-is-long-enough-1234';
const NOW = Date.UTC(2026, 11, 3);
const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

describe('JWT share tokens', () => {
  it('a token signed by the server opens and keeps its claims', () => {
    const token = signJwt({ name: 'Muhu', score: 950 }, SECRET, 3600, NOW);
    assert.equal(token.split('.').length, 3);
    const check = verifyJwt(token, SECRET, NOW + 1000);
    assert.ok(check.ok);
    assert.equal(check.claims.score, 950);
    assert.equal(check.claims.exp - check.claims.iat, 3600);
  });

  it('changing the score in the token breaks the signature', () => {
    const [header, , signature] = signJwt({ name: 'Muhu', score: 950 }, SECRET, 3600, NOW).split('.');
    const forged = `${header}.${b64({ name: 'Muhu', score: 999999, iat: NOW / 1000, exp: NOW / 1000 + 3600 })}.${signature}`;
    assert.deepEqual(verifyJwt(forged, SECRET, NOW), { ok: false, reason: 'bad_signature' });
  });

  it('a token signed with another secret is refused', () => {
    assert.deepEqual(verifyJwt(signJwt({ score: 1 }, 'another-secret', 3600, NOW), SECRET, NOW), { ok: false, reason: 'bad_signature' });
  });

  it('an unsigned "alg: none" token is refused', () => {
    const unsigned = `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ score: 999999, iat: 1, exp: 9_999_999_999 })}.`;
    assert.deepEqual(verifyJwt(unsigned, SECRET, NOW), { ok: false, reason: 'malformed' });
  });

  it('an expired token is refused', () => {
    const token = signJwt({ score: 1 }, SECRET, 60, NOW);
    assert.deepEqual(verifyJwt(token, SECRET, NOW + 61_000), { ok: false, reason: 'expired' });
  });

  it('rubbish is refused without throwing', () => {
    for (const bad of [undefined, 42, '', 'abc', 'a.b', 'a.b.c.d', 'x'.repeat(5000)]) {
      assert.equal(verifyJwt(bad, SECRET, NOW).ok, false);
    }
  });
});
