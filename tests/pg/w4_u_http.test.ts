import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { adminConfig, cleanupTestDb, createTestToken, initTestDb, makeReq, type TestEnv } from './fixtures/pgr3_0_fixture';
import { setPool } from '../../src/server/db/pool';
import { GET as getOrders } from '../../src/app/api/v2/portal/orders/route';
import { POST as acceptInvite } from '../../src/app/api/v2/portal/invites/accept/route';
import { POST as createInvite } from '../../src/app/api/v2/portal/invites/route';

describe('W4 U-S: 포털 HTTP 프로토콜·멱등성·오류 정합성 검증 (w4_u_http)', () => {
  let env: TestEnv;
  let client: Client;
  let tokenA: string;
  let staffToken: string;
  let principalAId: string;

  beforeAll(async () => {
    env = await initTestDb('w4_u_http');
    setPool({ database: env.testDbName, user: 'postgres' });
    client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();

    const authUserId = crypto.randomUUID();
    tokenA = await createTestToken(authUserId);
    staffToken = await createTestToken(env.seed.userAId, { aal: 'aal2' });

    principalAId = crypto.randomUUID();
    await client.query(
      `INSERT INTO app.portal_principal (id, company_id, party_id, auth_user_id, status)
       VALUES ($1, $2, $3, $4, 'ACTIVE')`,
      [principalAId, env.seed.companyAId, env.seed.partyId, authUserId]
    );
  });

  afterAll(async () => {
    if (client) await client.end();
    await cleanupTestDb(env?.testDbName);
  });

  it('1. GET 전용 라우트에 비인가 메소드(POST) 호출 시 405 METHOD_NOT_ALLOWED를 반환해야 한다', async () => {
    const res = await getOrders(
      makeReq({ method: 'POST', url: '/api/v2/portal/orders', token: tokenA })
    );
    expect(res.status).toBe(405);
  });

  it('2. 쓰기 라우트에 Idempotency-Key 헤더 누락 시 400 IDEMPOTENCY_KEY_REQUIRED를 반환해야 한다', async () => {
    const req = new Request('http://localhost/api/v2/portal/invites/accept', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${tokenA}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ token: '1111222233334444' }),
    });
    const res = await acceptInvite(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error.code).toBe('IDEMPOTENCY_KEY_REQUIRED');
  });

  it('3. 잘못된 JSON 본문 전달 시 400 INVALID_JSON을 반환해야 한다', async () => {
    const req = new Request('http://localhost/api/v2/portal/invites/accept', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${tokenA}`,
        'idempotency-key': `idem-${crypto.randomUUID()}`,
        'content-type': 'application/json',
      },
      body: '{ broken json ...',
    });
    const res = await acceptInvite(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error.code).toBe('INVALID_JSON');
  });

  it('4. 스키마 유효성 실패(비어있는 초대 토큰 등) 시 400 VALIDATION_ERROR를 반환해야 한다', async () => {
    const res = await acceptInvite(
      makeReq({
        method: 'POST',
        url: '/api/v2/portal/invites/accept',
        token: tokenA,
        body: { token: 'short' },
      })
    );
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error.code).toBe('VALIDATION_ERROR');
  });

  it('5. 같은 Idempotency-Key와 동일 본문으로 재요청 시 캐시된 결과를 반환하고 중복 처리를 차단해야 한다', async () => {
    const createRes = await createInvite(
      makeReq({
        method: 'POST',
        url: '/api/v2/portal/invites',
        token: staffToken,
        companyId: env.seed.companyAId,
        body: { party_id: env.seed.partyId, expires_at: new Date(Date.now() + 86400000).toISOString() },
      })
    );
    const { token } = await createRes.json();
    const customerToken = await createTestToken(crypto.randomUUID());
    const fixedIdemKey = `idem-fixed-${crypto.randomUUID()}`;

    const res1 = await acceptInvite(
      makeReq({
        method: 'POST',
        url: '/api/v2/portal/invites/accept',
        token: customerToken,
        idemKey: fixedIdemKey,
        body: { token },
      })
    );
    expect(res1.status).toBe(200);
    const body1 = await res1.json();

    const res2 = await acceptInvite(
      makeReq({
        method: 'POST',
        url: '/api/v2/portal/invites/accept',
        token: customerToken,
        idemKey: fixedIdemKey,
        body: { token },
      })
    );
    expect(res2.status).toBe(200);
    const body2 = await res2.json();
    expect(body2.principal_id).toBe(body1.principal_id);
  });

  it('6. 타인의 x-portal-principal-id 헤더를 위조 주입해도 403 차단되어야 한다', async () => {
    const forgedPrincipalId = crypto.randomUUID();
    const req = new Request('http://localhost/api/v2/portal/orders', {
      method: 'GET',
      headers: {
        authorization: `Bearer ${tokenA}`,
        'x-portal-principal-id': forgedPrincipalId,
      },
    });
    const res = await getOrders(req);
    expect(res.status).toBe(403);
  });

  it('7. 모든 정상 JSON 응답은 application/json charset=utf-8 헤더를 포함해야 한다', async () => {
    const res = await getOrders(
      makeReq({ method: 'GET', url: '/api/v2/portal/orders', token: tokenA })
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/json');
    expect(res.headers.get('content-type')).toContain('charset=utf-8');
  });
});
