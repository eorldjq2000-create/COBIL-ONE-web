import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { adminConfig, cleanupTestDb, createTestToken, initTestDb, makeReq, type TestEnv } from './fixtures/pgr3_0_fixture';
import { setPool } from '../../src/server/db/pool';
import { GET as getMe, PATCH as patchMe } from '../../src/app/api/v2/portal/me/route';

describe('W4 U: PATCH /api/v2/portal/me (w4_u_patch_me)', () => {
  let env: TestEnv;
  let client: Client;
  let tokenA: string;
  let principalAId: string;
  let principalBId: string;

  beforeAll(async () => {
    env = await initTestDb('w4_u_patch_me');
    setPool({ database: env.testDbName, user: 'postgres' });
    client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();

    const authUserA = crypto.randomUUID();
    const authUserB = crypto.randomUUID();
    tokenA = await createTestToken(authUserA);

    principalAId = crypto.randomUUID();
    principalBId = crypto.randomUUID();

    await client.query(
      `INSERT INTO app.portal_principal (id, company_id, party_id, auth_user_id, status)
       VALUES ($1, $2, $3, $4, 'ACTIVE')`,
      [principalAId, env.seed.companyAId, env.seed.partyId, authUserA]
    );

    await client.query(
      `INSERT INTO app.portal_principal (id, company_id, party_id, auth_user_id, status)
       VALUES ($1, $2, $3, $4, 'ACTIVE')`,
      [principalBId, env.seed.companyAId, env.seed.partyId, authUserB]
    );
  });

  afterAll(async () => {
    if (client) await client.end();
    await cleanupTestDb(env?.testDbName);
  });

  it('(a) PATCH name: "  홍길동 " -> 200, GET name: "홍길동", DB display_name: "홍길동" & row_version +1', async () => {
    const r1 = await client.query('SELECT row_version, display_name FROM app.portal_principal WHERE id = $1', [principalAId]);
    const initVersion = r1.rows[0].row_version;

    const res = await patchMe(makeReq({
      method: 'PATCH',
      url: '/api/v2/portal/me',
      token: tokenA,
      idemKey: `idem-${crypto.randomUUID()}`,
      body: { name: '  홍길동 ' },
    }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ ok: true, name: '홍길동' });

    const getRes = await getMe(makeReq({ method: 'GET', url: '/api/v2/portal/me', token: tokenA }));
    expect(getRes.status).toBe(200);
    const getBody = await getRes.json();
    expect(getBody.name).toBe('홍길동');

    const r2 = await client.query('SELECT row_version, display_name FROM app.portal_principal WHERE id = $1', [principalAId]);
    expect(r2.rows[0].display_name).toBe('홍길동');
    expect(Number(r2.rows[0].row_version)).toBe(Number(initVersion) + 1);
  });

  it('(b) name: "" -> 400, DB 그대로', async () => {
    const before = await client.query('SELECT row_version, display_name FROM app.portal_principal WHERE id = $1', [principalAId]);
    const res = await patchMe(makeReq({
      method: 'PATCH',
      url: '/api/v2/portal/me',
      token: tokenA,
      idemKey: `idem-${crypto.randomUUID()}`,
      body: { name: '' },
    }));
    expect(res.status).toBe(400);
    const after = await client.query('SELECT row_version, display_name FROM app.portal_principal WHERE id = $1', [principalAId]);
    expect(after.rows[0].display_name).toBe(before.rows[0].display_name);
    expect(after.rows[0].row_version).toBe(before.rows[0].row_version);
  });

  it('(c) name: "x".repeat(101) -> 400', async () => {
    const res = await patchMe(makeReq({
      method: 'PATCH',
      url: '/api/v2/portal/me',
      token: tokenA,
      idemKey: `idem-${crypto.randomUUID()}`,
      body: { name: 'x'.repeat(101) },
    }));
    expect(res.status).toBe(400);
  });

  it('(d) name: "a", extra: 1 -> 400', async () => {
    const res = await patchMe(makeReq({
      method: 'PATCH',
      url: '/api/v2/portal/me',
      token: tokenA,
      idemKey: `idem-${crypto.randomUUID()}`,
      body: { name: 'a', extra: 1 },
    }));
    expect(res.status).toBe(400);
  });

  it('(e) 멱등키 없음 -> 400 IDEMPOTENCY_KEY_REQUIRED', async () => {
    const req = new Request('http://localhost/api/v2/portal/me', {
      method: 'PATCH',
      headers: {
        authorization: `Bearer ${tokenA}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ name: '홍길동' }),
    });
    const res = await patchMe(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error.code).toBe('IDEMPOTENCY_KEY_REQUIRED');
  });

  it('(f) 같은 멱등키·같은 본문 재전송 -> 같은 응답, row_version 한 번만 증가', async () => {
    const fixedKey = `idem-fixed-${crypto.randomUUID()}`;
    const rBefore = await client.query('SELECT row_version FROM app.portal_principal WHERE id = $1', [principalAId]);
    const vBefore = rBefore.rows[0].row_version;

    const res1 = await patchMe(makeReq({
      method: 'PATCH',
      url: '/api/v2/portal/me',
      token: tokenA,
      idemKey: fixedKey,
      body: { name: '재전송테스트' },
    }));
    expect(res1.status).toBe(200);
    const body1 = await res1.json();

    const res2 = await patchMe(makeReq({
      method: 'PATCH',
      url: '/api/v2/portal/me',
      token: tokenA,
      idemKey: fixedKey,
      body: { name: '재전송테스트' },
    }));
    expect(res2.status).toBe(200);
    const body2 = await res2.json();
    expect(body2).toEqual(body1);

    const rAfter = await client.query('SELECT row_version FROM app.portal_principal WHERE id = $1', [principalAId]);
    expect(Number(rAfter.rows[0].row_version)).toBe(Number(vBefore) + 1);
  });

  it('(g) 다른 거래처 주체의 행은 바뀌지 않는다', async () => {
    const rBBefore = await client.query('SELECT row_version, display_name FROM app.portal_principal WHERE id = $1', [principalBId]);
    await patchMe(makeReq({
      method: 'PATCH',
      url: '/api/v2/portal/me',
      token: tokenA,
      idemKey: `idem-${crypto.randomUUID()}`,
      body: { name: '새이름A' },
    }));
    const rBAfter = await client.query('SELECT row_version, display_name FROM app.portal_principal WHERE id = $1', [principalBId]);
    expect(rBAfter.rows[0].display_name).toBe(rBBefore.rows[0].display_name);
    expect(rBAfter.rows[0].row_version).toBe(rBBefore.rows[0].row_version);
  });
});
