import { describe, it, expect, beforeAll } from 'vitest';
import * as jose from 'jose';
import crypto from 'node:crypto';
import { verifyAccessToken } from '../../src/server/auth/verifyAccessToken';
import { defineRoute } from '../../src/server/http/defineRoute';

describe('src/server/auth/ & Item 7: 토큰 검증 규격', () => {
  let publicKeyPem: string;
  let privateKey: jose.KeyLike;
  let foreignPrivateKey: jose.KeyLike;
  const testIssuer = 'https://auth.cobil.test';
  const testAudience = 'authenticated';

  beforeAll(async () => {
    // Generate test RSA keypair
    const { publicKey, privateKey: privKey } = await jose.generateKeyPair('RS256');
    privateKey = privKey;
    publicKeyPem = await jose.exportSPKI(publicKey);

    const { privateKey: foreignPriv } = await jose.generateKeyPair('RS256');
    foreignPrivateKey = foreignPriv;

    process.env.AUTH_PUBLIC_KEY_PEM = publicKeyPem;
    process.env.SUPABASE_JWT_ISSUER = testIssuer;
    process.env.SUPABASE_JWT_AUD = testAudience;
  });

  const dummyRoute = defineRoute({
    method: 'POST',
    handler: async () => ({ success: true }),
  });

  function makeAuthReq(token: string) {
    return new Request('http://localhost/api/test', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${token}`,
        'x-company-id': crypto.randomUUID(),
        'idempotency-key': 'idem-test',
      },
      body: JSON.stringify({}),
    });
  }

  async function createToken(payload: Record<string, unknown> = {}, signKey = privateKey) {
    return new jose.SignJWT(payload)
      .setProtectedHeader({ alg: 'RS256' })
      .setSubject(crypto.randomUUID())
      .setAudience(testAudience)
      .setIssuer(testIssuer)
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(signKey);
  }

  it('유효한 액세스 토큰 검증 성공', async () => {
    const user_id = crypto.randomUUID();
    const token = await new jose.SignJWT({ email: 'user@example.com' })
      .setProtectedHeader({ alg: 'RS256' })
      .setSubject(user_id)
      .setAudience(testAudience)
      .setIssuer(testIssuer)
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(privateKey);

    const authUser = await verifyAccessToken(token);
    expect(authUser.id).toBe(user_id);
    expect(authUser.email).toBe('user@example.com');
  });

  it('exp 없는 토큰 401 거부', async () => {
    const token = await new jose.SignJWT({ email: 'user@example.com' })
      .setProtectedHeader({ alg: 'RS256' })
      .setSubject(crypto.randomUUID())
      .setAudience(testAudience)
      .setIssuer(testIssuer)
      .setIssuedAt()
      .sign(privateKey);

    await expect(verifyAccessToken(token)).rejects.toThrow();
    const res = await dummyRoute(makeAuthReq(token));
    expect(res.status).toBe(401);
  });

  it('exp 가 과거인 토큰 401 거부', async () => {
    const past = Math.floor(Date.now() / 1000) - 120;
    const token = await new jose.SignJWT({ email: 'user@example.com' })
      .setProtectedHeader({ alg: 'RS256' })
      .setSubject(crypto.randomUUID())
      .setAudience(testAudience)
      .setIssuer(testIssuer)
      .setIssuedAt(past - 3600)
      .setExpirationTime(past)
      .sign(privateKey);

    await expect(verifyAccessToken(token)).rejects.toThrow();
    const res = await dummyRoute(makeAuthReq(token));
    expect(res.status).toBe(401);
  });

  it('다른 iss 토큰 401 거부', async () => {
    const token = await new jose.SignJWT({ email: 'user@example.com' })
      .setProtectedHeader({ alg: 'RS256' })
      .setSubject(crypto.randomUUID())
      .setAudience(testAudience)
      .setIssuer('https://malicious.issuer.test')
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(privateKey);

    await expect(verifyAccessToken(token)).rejects.toThrow();
    const res = await dummyRoute(makeAuthReq(token));
    expect(res.status).toBe(401);
  });

  it('HS256 토큰 401 거부', async () => {
    const secret = new TextEncoder().encode('symmetric-secret-key-at-least-32-chars!');
    const token = await new jose.SignJWT({ email: 'user@example.com' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(crypto.randomUUID())
      .setAudience(testAudience)
      .setIssuer(testIssuer)
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(secret);

    await expect(verifyAccessToken(token)).rejects.toThrow();
    const res = await dummyRoute(makeAuthReq(token));
    expect(res.status).toBe(401);
  });

  it('aud 다름 401 거부', async () => {
    const token = await new jose.SignJWT({ email: 'user@example.com' })
      .setProtectedHeader({ alg: 'RS256' })
      .setSubject(crypto.randomUUID())
      .setAudience('wrong-audience')
      .setIssuer(testIssuer)
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(privateKey);

    await expect(verifyAccessToken(token)).rejects.toThrow();
    const res = await dummyRoute(makeAuthReq(token));
    expect(res.status).toBe(401);
  });

  it('다른 키로 서명된 토큰 거부', async () => {
    const token = await createToken({}, foreignPrivateKey);
    await expect(verifyAccessToken(token)).rejects.toThrow();
  });

  it('빈 문자열 또는 잘못된 형식의 토큰 거부', async () => {
    await expect(verifyAccessToken('')).rejects.toThrow();
    await expect(verifyAccessToken('invalid.token.here')).rejects.toThrow();
  });

  it('SUPABASE_JWT_ISSUER 환경변수 누락 시 실패', async () => {
    const saved = process.env.SUPABASE_JWT_ISSUER;
    delete process.env.SUPABASE_JWT_ISSUER;
    try {
      const validToken = await createToken();
      await expect(verifyAccessToken(validToken)).rejects.toThrow(/SUPABASE_JWT_ISSUER/);
    } finally {
      process.env.SUPABASE_JWT_ISSUER = saved;
    }
  });
});
