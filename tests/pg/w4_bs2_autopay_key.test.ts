import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { initTestDb, cleanupTestDb, adminConfig, TestEnv } from './fixtures/pgr3_0_fixture';
import { TEST_ENV, seedBillingForCompany, grantPayment, portoneMock, makeReq } from './fixtures/bs1_payment_fixture';
import { POST as keyPOST } from '@/app/api/v2/billing/billing-keys/route';
import { POST as revokePOST } from '@/app/api/v2/billing/billing-keys/revoke/route';
import { safeFetch } from '@/server/outbound';

vi.mock('@/server/outbound', async (orig) => ({ ...(await orig<typeof import('@/server/outbound')>()), safeFetch: vi.fn() }));

describe('W4-BS2 Autopay Billing Key (tests/pg/w4_bs2_autopay_key.test.ts)', () => {
  let env: TestEnv; let client: Client; let pMock: ReturnType<typeof portoneMock>;
  let origEnv: NodeJS.ProcessEnv; let origFetch: typeof globalThis.fetch;
  let getCallCount = 0; let delCallCount = 0;
  let getHandler: ((key: string) => Promise<Response> | Response) | null = null;
  let delHandler: ((key: string) => Promise<Response> | Response) | null = null;

  beforeAll(async () => {
    origEnv = { ...process.env }; Object.assign(process.env, TEST_ENV);
    process.env.BILLING_KEY_ENCRYPTION_KEY = crypto.randomBytes(32).toString('hex');
    origFetch = globalThis.fetch;
    globalThis.fetch = vi.fn().mockImplementation(() => { throw new Error('DIRECT_FETCH_FORBIDDEN'); });
    env = await initTestDb('w4_bs2_key');
    client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();
    await seedBillingForCompany(client, env.seed.companyAId);
    await grantPayment(client, env.seed.companyAId, env.seed.memberAId);
    const planB = crypto.randomUUID();
    await client.query("INSERT INTO app.tax_code (id, company_id, code, name, rate, deductible, valid_from, source) VALUES ($1, $2, 'VAT10', '부가가치세 10%', 0.1, true, '2020-01-01', 'system') ON CONFLICT DO NOTHING", [crypto.randomUUID(), env.seed.companyBId]);
    await client.query("INSERT INTO app.plan_version (id, company_id, plan_code, version_no, price_krw, features, valid_from) VALUES ($1, $2, 'BIZ_FLAT', 1, 100000, '{\"maxStaff\":10}', '2026-01-01')", [planB, env.seed.companyBId]);
    const bB = (await client.query("INSERT INTO app.billing_account (id, company_id, status) VALUES (app.uuidv7(), $1, 'ACTIVE') RETURNING id", [env.seed.companyBId])).rows[0].id;
    await client.query("INSERT INTO app.subscription (id, company_id, billing_account_id, plan_version_id, starts_on, status) VALUES (app.uuidv7(), $1, $2, $3, '2026-01-01', 'ACTIVE')", [env.seed.companyBId, bB, planB]);
    await grantPayment(client, env.seed.companyBId, env.seed.memberBId);
  });

  afterAll(async () => {
    globalThis.fetch = origFetch; process.env = origEnv;
    await client?.end(); await cleanupTestDb(env?.testDbName);
  });

  beforeEach(() => {
    pMock = portoneMock(); getCallCount = 0; delCallCount = 0; getHandler = null; delHandler = null;
    vi.mocked(safeFetch).mockImplementation((async (input: any, init: any) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input?.url;
      const mDel = url?.match(/\/billing-keys\/([^?]+)/);
      if (mDel && (init?.method || 'GET').toUpperCase() === 'DELETE') {
        delCallCount++;
        if (delHandler) return await delHandler(decodeURIComponent(mDel[1]));
        return new Response(JSON.stringify({}), { status: 200 });
      }
      const mGet = url?.match(/\/billing-keys\/([^?]+)/);
      if (mGet && (init?.method || 'GET').toUpperCase() === 'GET') {
        getCallCount++;
        if (getHandler) return await getHandler(decodeURIComponent(mGet[1]));
        return new Response(JSON.stringify({ status: 'ISSUED', storeId: process.env.NEXT_PUBLIC_PORTONE_STORE_ID, customer: { id: `cmp_${env.seed.companyAId}` } }), { status: 200 });
      }
      return pMock.mockSafeFetch(input, init);
    }) as any);
  });

  const postKey = (body: any, uid = env.seed.userAId, cid = env.seed.companyAId) =>
    makeReq('http://localhost/api/v2/billing/billing-keys', body, uid, cid, crypto.randomUUID()).then(keyPOST);
  const postRevoke = (body: any = {}, uid = env.seed.userAId, cid = env.seed.companyAId) =>
    makeReq('http://localhost/api/v2/billing/billing-keys/revoke', body, uid, cid, crypto.randomUUID()).then(revokePOST);

  it('K1~K6 등록 성공, 유효성 검사, 중복 방지', async () => {
    // K1 정상 등록
    const res1 = await postKey({ billingKey: 'bk_secret_12345' });
    expect(res1.status).toBe(201);
    const body1 = await res1.json();
    expect(body1).toMatchObject({ billingKeyId: expect.any(String), autoRenew: true });
    expect(JSON.stringify(body1).includes('bk_secret_12345')).toBe(false);

    const bRow = (await client.query('SELECT status, billing_key_enc, position(convert_to(\'bk_secret_12345\', \'UTF8\') in billing_key_enc) as pos FROM app.billing_key WHERE id=$1', [body1.billingKeyId])).rows[0];
    expect(bRow.status).toBe('ACTIVE');
    expect(Number(bRow.pos)).toBe(0);

    const sub = (await client.query('SELECT auto_renew FROM app.subscription WHERE company_id=$1', [env.seed.companyAId])).rows[0];
    expect(sub.auto_renew).toBe(true);
    const srr = (await client.query('SELECT count(*)::int FROM app.subscription_renewal_route WHERE target_company_id=$1', [env.seed.companyAId])).rows[0].count;
    expect(srr).toBe(1);

    // K6 중복 등록 -> 409
    const resDup = await postKey({ billingKey: 'bk_another' });
    expect(resDup.status).toBe(409);
    expect((await resDup.json()).error.code).toBe('BILLING_KEY_EXISTS');

    // 회사 B에서 유효성 검사 (K2, K3, K4, K5)
    // K2 남의 고객
    getHandler = () => new Response(JSON.stringify({ status: 'ISSUED', storeId: process.env.NEXT_PUBLIC_PORTONE_STORE_ID, customer: { id: `cmp_${env.seed.companyAId}` } }), { status: 200 });
    const resK2 = await postKey({ billingKey: 'bk_k2' }, env.seed.userBId, env.seed.companyBId);
    expect(resK2.status).toBe(400); expect((await resK2.json()).error.code).toBe('BILLING_KEY_INVALID');

    // K3 다른 상점
    getHandler = () => new Response(JSON.stringify({ status: 'ISSUED', storeId: 'store-other', customer: { id: `cmp_${env.seed.companyBId}` } }), { status: 200 });
    const resK3 = await postKey({ billingKey: 'bk_k3' }, env.seed.userBId, env.seed.companyBId);
    expect(resK3.status).toBe(400); expect((await resK3.json()).error.code).toBe('BILLING_KEY_INVALID');

    // K4 삭제된 키
    getHandler = () => new Response(JSON.stringify({ status: 'DELETED', storeId: process.env.NEXT_PUBLIC_PORTONE_STORE_ID, customer: { id: `cmp_${env.seed.companyBId}` } }), { status: 200 });
    const resK4 = await postKey({ billingKey: 'bk_k4' }, env.seed.userBId, env.seed.companyBId);
    expect(resK4.status).toBe(400); expect((await resK4.json()).error.code).toBe('BILLING_KEY_INVALID');

    // K5 GET 실패 (throw, 404, 500)
    for (const failHandler of [() => { throw new Error('NET_ERR'); }, () => new Response('', { status: 404 }), () => new Response('', { status: 500 })]) {
      getHandler = failHandler;
      const resK5 = await postKey({ billingKey: 'bk_k5' }, env.seed.userBId, env.seed.companyBId);
      expect(resK5.status).toBe(502); expect((await resK5.json()).error.code).toBe('PORTONE_LOOKUP_FAILED');
    }
    const bCountB = (await client.query('SELECT count(*)::int FROM app.billing_key WHERE company_id=$1', [env.seed.companyBId])).rows[0].count;
    expect(bCountB).toBe(0);
  });

  it('K7~K9 권한 없음, 잘못된 body, 암호화 키 없음', async () => {
    // K7 권한 없음
    const resK7 = await postKey({ billingKey: 'bk_perm' }, env.seed.userNoPermId, env.seed.companyAId);
    expect(resK7.status).toBe(403); expect(getCallCount).toBe(0);

    // K8 잘못된 body (빈 문자열, 201자, unknown key)
    const resEmpty = await postKey({ billingKey: '' });
    expect(resEmpty.status).toBe(400);
    const resLong = await postKey({ billingKey: 'a'.repeat(201) });
    expect(resLong.status).toBe(400);
    const resUnknown = await postKey({ billingKey: 'bk_ok', extra: 1 });
    expect(resUnknown.status).toBe(400);
    expect(getCallCount).toBe(0);

    // K9 암호화 키 없음
    const origEnc = process.env.BILLING_KEY_ENCRYPTION_KEY;
    delete process.env.BILLING_KEY_ENCRYPTION_KEY;
    try {
      const resK9 = await postKey({ billingKey: 'bk_k9' }, env.seed.userBId, env.seed.companyBId);
      expect(resK9.status).toBe(503);
      expect((await resK9.json()).error.code).toBe('BILLING_KEY_ENCRYPTION_NOT_CONFIGURED');
    } finally {
      process.env.BILLING_KEY_ENCRYPTION_KEY = origEnc;
    }
  });

  it('K10~K13 해지 및 격리 검증', async () => {
    // K12 해지 대상 없음 (회사 B)
    const resK12 = await postRevoke({}, env.seed.userBId, env.seed.companyBId);
    expect(resK12.status).toBe(404);
    expect((await resK12.json()).error.code).toBe('BILLING_KEY_NOT_FOUND');
    expect(delCallCount).toBe(0);

    // K10 해지 성공 (회사 A)
    const resK10 = await postRevoke({}, env.seed.userAId, env.seed.companyAId);
    expect(resK10.status).toBe(200);
    expect(await resK10.json()).toEqual({ revoked: true });
    const bA = (await client.query('SELECT status, revoked_at FROM app.billing_key WHERE company_id=$1', [env.seed.companyAId])).rows[0];
    expect(bA.status).toBe('REVOKED');
    expect(bA.revoked_at).not.toBeNull();
    const subA = (await client.query('SELECT auto_renew FROM app.subscription WHERE company_id=$1', [env.seed.companyAId])).rows[0];
    expect(subA.auto_renew).toBe(false);
    expect(delCallCount).toBe(1);

    // K11 해지 시 DELETE 실패해도 200 반환 및 outbox 등록
    // 회사 B에 키 등록 후 DELETE 실패 테스트
    getHandler = () => new Response(JSON.stringify({ status: 'ISSUED', storeId: process.env.NEXT_PUBLIC_PORTONE_STORE_ID, customer: { id: `cmp_${env.seed.companyBId}` } }), { status: 200 });
    await postKey({ billingKey: 'bk_for_k11' }, env.seed.userBId, env.seed.companyBId);
    delHandler = () => { throw new Error('DEL_FAIL'); };
    const resK11 = await postRevoke({}, env.seed.userBId, env.seed.companyBId);
    expect(resK11.status).toBe(200);
    expect(await resK11.json()).toEqual({ revoked: true });
    const outK11 = (await client.query("SELECT * FROM app.outbox_event WHERE topic='billing_key_delete_failed' AND company_id=$1", [env.seed.companyBId])).rows;
    expect(outK11.length).toBe(1);

    // K13 다른 회사 격리 검증: B 회원 세션으로 A 키 조회 불가 및 route에 비밀키 열 없음
    await client.query('BEGIN');
    await client.query('SET ROLE cobil_app');
    await client.query('SELECT app.begin_request($1::uuid, $2::uuid, null)', [env.seed.memberBId, env.seed.companyBId]);
    const isoRes = await client.query('SELECT * FROM app.billing_key WHERE company_id = $1', [env.seed.companyAId]);
    expect(isoRes.rows.length).toBe(0);
    await client.query('ROLLBACK');
    await client.query('RESET ROLE');

    const routeCols = (await client.query("SELECT column_name FROM information_schema.columns WHERE table_schema='app' AND table_name='subscription_renewal_route'")).rows.map(r => r.column_name);
    expect(routeCols.some(col => col.includes('key') && col !== 'subscription_id')).toBe(false);
  });
});
