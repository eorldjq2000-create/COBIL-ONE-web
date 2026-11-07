import { describe, it, expect, beforeAll } from 'vitest';
import * as jose from 'jose';
import crypto from 'node:crypto';
import { verifyAccessToken } from '../../src/server/auth/verifyAccessToken';

describe('PGR2C: 만료 토큰 거부 및 만료 경계 시험', () => {
  let publicKeyPem: string;
  let privateKey: jose.KeyLike;
  const testIssuer = 'https://auth.cobil.test';
  const testAudience = 'authenticated';

  beforeAll(async () => {
    const { publicKey, privateKey: privKey } = await jose.generateKeyPair('RS256');
    privateKey = privKey;
    publicKeyPem = await jose.exportSPKI(publicKey);

    process.env.AUTH_PUBLIC_KEY_PEM = publicKeyPem;
    process.env.SUPABASE_JWT_ISSUER = testIssuer;
    process.env.SUPABASE_JWT_AUD = testAudience;
  });

  it('만료된 토큰 거부 (iat 1시간 전, exp 30분 전)', async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const token = await new jose.SignJWT({ email: 'expired@example.com' })
      .setProtectedHeader({ alg: 'RS256' })
      .setSubject(crypto.randomUUID())
      .setAudience(testAudience)
      .setIssuer(testIssuer)
      .setIssuedAt(nowSec - 3600)
      .setExpirationTime(nowSec - 1800)
      .sign(privateKey);

    await expect(verifyAccessToken(token)).rejects.toThrow();
  });

  it('경계 시험: exp = 지금 + 5초 -> 통과', async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const user_id = crypto.randomUUID();
    const token = await new jose.SignJWT({ email: 'valid@example.com' })
      .setProtectedHeader({ alg: 'RS256' })
      .setSubject(user_id)
      .setAudience(testAudience)
      .setIssuer(testIssuer)
      .setIssuedAt(nowSec)
      .setExpirationTime(nowSec + 5)
      .sign(privateKey);

    const authUser = await verifyAccessToken(token);
    expect(authUser.id).toBe(user_id);
    expect(authUser.email).toBe('valid@example.com');
  });

  it('경계 시험: exp = 지금 - 1초 -> 거부', async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const token = await new jose.SignJWT({ email: 'just-expired@example.com' })
      .setProtectedHeader({ alg: 'RS256' })
      .setSubject(crypto.randomUUID())
      .setAudience(testAudience)
      .setIssuer(testIssuer)
      .setIssuedAt(nowSec - 10)
      .setExpirationTime(nowSec - 1)
      .sign(privateKey);

    await expect(verifyAccessToken(token)).rejects.toThrow();
  });
});
