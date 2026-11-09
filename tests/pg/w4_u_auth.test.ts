import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import * as jose from 'jose';
import { adminConfig, cleanupTestDb, createTestToken, initTestDb, makeReq, type TestEnv } from './fixtures/pgr3_0_fixture';
import { setPool } from '../../src/server/db/pool';
import { GET as getMe } from '../../src/app/api/v2/portal/me/route';

describe('W4 U-S: 포털 인증·별도 Principal 검증 (w4_u_auth)', () => {
  let env: TestEnv;
  let client: Client;
  let tokenActive: string;
  let tokenStaffOnly: string;
  let tokenSuspended: string;
  let tokenRevoked: string;
  let tokenExpired: string;
  let tokenInvalidSig: string;
  let userActiveId: string;
  let userSuspendedId: string;
  let userRevokedId: string;
  let principalActiveId: string;

  beforeAll(async () => {
    env = await initTestDb('w4_u_auth');
    setPool({ database: env.testDbName, user: 'postgres' });
    client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();

    userActiveId = crypto.randomUUID();
    tokenActive = await createTestToken(userActiveId);

    principalActiveId = crypto.randomUUID();
    await client.query(
      `INSERT INTO app.portal_principal (id, company_id, party_id, auth_user_id, status)
       VALUES ($1, $2, $3, $4, 'ACTIVE')`,
      [principalActiveId, env.seed.companyAId, env.seed.partyId, userActiveId]
    );

    // 직원 멤버십만 있고 portal_principal은 없는 계정
    tokenStaffOnly = await createTestToken(env.seed.userAId);

    // 정지된 포털 계정
    userSuspendedId = crypto.randomUUID();
    tokenSuspended = await createTestToken(userSuspendedId);
    await client.query(
      `INSERT INTO app.portal_principal (id, company_id, party_id, auth_user_id, status)
       VALUES ($1, $2, $3, $4, 'SUSPENDED')`,
      [crypto.randomUUID(), env.seed.companyAId, env.seed.partyId, userSuspendedId]
    );

    // 폐기된 포털 계정
    userRevokedId = crypto.randomUUID();
    tokenRevoked = await createTestToken(userRevokedId);
    await client.query(
      `INSERT INTO app.portal_principal (id, company_id, party_id, auth_user_id, status)
       VALUES ($1, $2, $3, $4, 'REVOKED')`,
      [crypto.randomUUID(), env.seed.companyAId, env.seed.partyId, userRevokedId]
    );

    // 만료된 토큰
    const { privateKey } = await jose.generateKeyPair('RS256');
    tokenExpired = await new jose.SignJWT({ aal: 'aal2' })
      .setProtectedHeader({ alg: 'RS256' })
      .setSubject(userActiveId)
      .setAudience(process.env.SUPABASE_JWT_AUD || 'authenticated')
      .setIssuer(process.env.SUPABASE_JWT_ISSUER || 'https://auth.cobil.test')
      .setIssuedAt(Math.floor(Date.now() / 1000) - 7200)
      .setExpirationTime(Math.floor(Date.now() / 1000) - 3600)
      .sign(privateKey);

    // 다른 서명 키로 생성된 잘못된 토큰
    tokenInvalidSig = await new jose.SignJWT({ aal: 'aal2' })
      .setProtectedHeader({ alg: 'RS256' })
      .setSubject(userActiveId)
      .setAudience(process.env.SUPABASE_JWT_AUD || 'authenticated')
      .setIssuer(process.env.SUPABASE_JWT_ISSUER || 'https://auth.cobil.test')
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(privateKey);
  });

  afterAll(async () => {
    if (client) await client.end();
    await cleanupTestDb(env?.testDbName);
  });

  it('1. 정상 활성 portal principal 계정은 /me 200 및 정보 조회가 성공해야 한다', async () => {
    const res = await getMe(
      makeReq({ method: 'GET', url: '/api/v2/portal/me', token: tokenActive })
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.principal_id).toBe(principalActiveId);
    expect(body.company_id).toBe(env.seed.companyAId);
    expect(body.party_id).toBe(env.seed.partyId);
    expect(body.status).toBe('ACTIVE');
    expect(body).not.toHaveProperty('member_id');
  });

  it('2. 직원 멤버십만 있고 portal_principal이 없는 계정은 403 거부되어야 한다', async () => {
    const res = await getMe(
      makeReq({ method: 'GET', url: '/api/v2/portal/me', token: tokenStaffOnly })
    );
    expect(res.status).toBe(403);
  });

  it('3. 정지(SUSPENDED) 상태의 portal principal은 403 거부되어야 한다', async () => {
    const res = await getMe(
      makeReq({ method: 'GET', url: '/api/v2/portal/me', token: tokenSuspended })
    );
    expect(res.status).toBe(403);
  });

  it('4. 폐기(REVOKED) 상태의 portal principal은 403 거부되어야 한다', async () => {
    const res = await getMe(
      makeReq({ method: 'GET', url: '/api/v2/portal/me', token: tokenRevoked })
    );
    expect(res.status).toBe(403);
  });

  it('5. 만료된 JWT 토큰은 401 UNAUTHORIZED 거부되어야 한다', async () => {
    const res = await getMe(
      makeReq({ method: 'GET', url: '/api/v2/portal/me', token: tokenExpired })
    );
    expect(res.status).toBe(401);
  });

  it('6. 서명이 유효하지 않은 JWT 토큰은 401 거부되어야 한다', async () => {
    const res = await getMe(
      makeReq({ method: 'GET', url: '/api/v2/portal/me', token: tokenInvalidSig })
    );
    expect(res.status).toBe(401);
  });

  it('7. 인증 헤더가 누락된 요청은 401 거부되어야 한다', async () => {
    const res = await getMe(
      makeReq({ method: 'GET', url: '/api/v2/portal/me' })
    );
    expect(res.status).toBe(401);
  });

  it('8. 포털에 등록되지 않은 임의의 Auth sub는 403 거부되어야 한다', async () => {
    const unknownToken = await createTestToken(crypto.randomUUID());
    const res = await getMe(
      makeReq({ method: 'GET', url: '/api/v2/portal/me', token: unknownToken })
    );
    expect(res.status).toBe(403);
  });
});
