import { describe, it, expect, beforeAll } from 'vitest';
import * as jose from 'jose';
import crypto from 'node:crypto';
import { verifyAccessToken } from '../../src/server/auth/verifyAccessToken';

describe('src/server/auth/', () => {
  let publicKeyPem: string;
  let privateKey: jose.KeyLike;
  let foreignPrivateKey: jose.KeyLike;

  beforeAll(async () => {
    // Generate test RSA keypair
    const { publicKey, privateKey: privKey } = await jose.generateKeyPair('RS256');
    privateKey = privKey;
    publicKeyPem = await jose.exportSPKI(publicKey);

    const { privateKey: foreignPriv } = await jose.generateKeyPair('RS256');
    foreignPrivateKey = foreignPriv;

    process.env.AUTH_PUBLIC_KEY_PEM = publicKeyPem;
  });

  async function createTestToken(payload: Record<string, unknown>, signKey = privateKey) {
    return new jose.SignJWT(payload)
      .setProtectedHeader({ alg: 'RS256' })
      .setSubject(crypto.randomUUID())
      .setAudience('authenticated')
      .setIssuer('supabase-test')
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(signKey);
  }

  it('유효한 액세스 토큰 검증 성공', async () => {
    const user_id = crypto.randomUUID();
    const token = await new jose.SignJWT({ email: 'user@example.com' })
      .setProtectedHeader({ alg: 'RS256' })
      .setSubject(user_id)
      .setAudience('authenticated')
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(privateKey);

    const authUser = await verifyAccessToken(token);
    expect(authUser.id).toBe(user_id);
    expect(authUser.email).toBe('user@example.com');
  });

  it('만료된 토큰 거부', async () => {
    const token = await new jose.SignJWT({})
      .setProtectedHeader({ alg: 'RS256' })
      .setSubject(crypto.randomUUID())
      .setAudience('authenticated')
      .setIssuedAt(Math.floor(Date.now() / 1000) - 3600)
      .setExpirationTime(Math.floor(Date.now() / 1000) - 1800)
      .sign(privateKey);

    await expect(verifyAccessToken(token)).rejects.toThrow();
  });

  it('다른 키로 서명된 토큰 거부', async () => {
    const token = await createTestToken({}, foreignPrivateKey);
    await expect(verifyAccessToken(token)).rejects.toThrow();
  });

  it('빈 문자열 또는 잘못된 형식의 토큰 거부', async () => {
    await expect(verifyAccessToken('')).rejects.toThrow();
    await expect(verifyAccessToken('invalid.token.here')).rejects.toThrow();
  });
});
