import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import { initTestDb, cleanupTestDb, adminConfig, TestEnv, createTestToken, makeReq } from './fixtures/pgr3_0_fixture';
import { GET } from '@/app/api/v2/billing/module-quote/route';

describe('PGR64 Module Quote (tests/pg/pgr64_module_quote.test.ts)', () => {
  let env: TestEnv;
  let admin: Client;
  let token: string;

  beforeAll(async () => {
    env = await initTestDb('pgr64_modq');
    admin = new Client({ ...adminConfig, database: env.testDbName });
    await admin.connect();
    token = await createTestToken(env.seed.userAId, { aal: 'aal1' });
  });

  afterAll(async () => {
    await admin?.end();
    await cleanupTestDb(env?.testDbName);
  });

  const callQuote = (modules?: string, extraSearch?: Record<string, any>, noToken = false) => {
    const search: Record<string, any> = {};
    if (modules !== undefined) search.modules = modules;
    if (extraSearch) Object.assign(search, extraSearch);
    const req = makeReq({
      method: 'GET',
      url: '/api/v2/billing/module-quote',
      token: noToken ? undefined : token,
      companyId: env.seed.companyAId,
      search,
    });
    return GET(req);
  };

  it('Q1 core 모듈 단독 견적 (toEqual)', async () => {
    const res = await callQuote('core');
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({
      lines: [{ module: 'core', price: 10000 }],
      basePrice: 10000,
      discountRate: 0,
      discountAmount: 0,
      finalPrice: 10000,
      currency: 'KRW',
    });
  });

  it('Q2 core,scm,sales 3개 모듈 견적 (10% 할인)', async () => {
    const res = await callQuote('core,scm,sales');
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.basePrice).toBe(50000);
    expect(body.discountRate).toBe(0.1);
    expect(body.discountAmount).toBe(5000);
    expect(body.finalPrice).toBe(45000);
    expect(body.lines).toEqual([
      { module: 'core', price: 10000 },
      { module: 'scm', price: 20000 },
      { module: 'sales', price: 20000 },
    ]);
  });

  it('Q3 core,scm,production,sales,finance,hr 6개 모듈 견적 (25% 할인)', async () => {
    const res = await callQuote('core,scm,production,sales,finance,hr');
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.basePrice).toBe(125000);
    expect(body.discountRate).toBe(0.25);
    expect(body.discountAmount).toBe(31250);
    expect(body.finalPrice).toBe(93750);
  });

  it('Q4 8개 모듈 전체 견적 (25% 할인)', async () => {
    const res = await callQuote('core,scm,production,sales,finance,hr,approval,qms');
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.basePrice).toBe(165000);
    expect(body.discountRate).toBe(0.25);
    expect(body.discountAmount).toBe(41250);
    expect(body.finalPrice).toBe(123750);
  });

  it('Q5 billing.module_price_scm = 30000 행 반영', async () => {
    await admin.query(`INSERT INTO app.platform_setting (setting_key, value) VALUES ($1, $2::jsonb)`, ['billing.module_price_scm', '30000']);
    try {
      const res = await callQuote('core,scm');
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.lines.find((l: any) => l.module === 'scm')?.price).toBe(30000);
      expect(body.basePrice).toBe(40000);
      expect(body.finalPrice).toBe(40000);
    } finally {
      await admin.query(`DELETE FROM app.platform_setting WHERE setting_key = $1`, ['billing.module_price_scm']);
    }
  });

  it('Q6 잘못된 가격 행(문자열, 음수, 초과) 시 기본값 20000 적용', async () => {
    for (const badVal of ['"abc"', '-5', '10000001']) {
      await admin.query(`INSERT INTO app.platform_setting (setting_key, value) VALUES ($1, $2::jsonb)`, ['billing.module_price_scm', badVal]);
      try {
        const res = await callQuote('core,scm');
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.lines.find((l: any) => l.module === 'scm')?.price).toBe(20000);
      } finally {
        await admin.query(`DELETE FROM app.platform_setting WHERE setting_key = $1`, ['billing.module_price_scm']);
      }
    }
  });

  it('Q7 billing.module_price_scm = 0 허용', async () => {
    await admin.query(`INSERT INTO app.platform_setting (setting_key, value) VALUES ($1, $2::jsonb)`, ['billing.module_price_scm', '0']);
    try {
      const res = await callQuote('core,scm');
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.lines.find((l: any) => l.module === 'scm')?.price).toBe(0);
      expect(body.basePrice).toBe(10000);
    } finally {
      await admin.query(`DELETE FROM app.platform_setting WHERE setting_key = $1`, ['billing.module_price_scm']);
    }
  });

  it('E1 scm 단독 (core 없음) -> CORE_MODULE_REQUIRED', async () => {
    const res = await callQuote('scm');
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error.code).toBe('CORE_MODULE_REQUIRED');
  });

  it('E2 core,addon_hometax (비매품) -> MODULE_NOT_FOR_SALE', async () => {
    const res = await callQuote('core,addon_hometax');
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error.code).toBe('MODULE_NOT_FOR_SALE');
  });

  it('E3 core,unknown -> MODULE_NOT_FOR_SALE', async () => {
    const res = await callQuote('core,unknown');
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error.code).toBe('MODULE_NOT_FOR_SALE');
  });

  it('E4 core,core (중복 모듈) -> DUPLICATE_MODULE', async () => {
    const res = await callQuote('core,core');
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error.code).toBe('DUPLICATE_MODULE');
  });

  it('E5 입력값 검증 실패(대문자/구분자, 누락, 추가 인자) -> VALIDATION_ERROR', async () => {
    const res1 = await callQuote('Core;x');
    expect(res1.status).toBe(400);
    expect((await res1.json()).error.code).toBe('VALIDATION_ERROR');

    const res2 = await callQuote();
    expect(res2.status).toBe(400);
    expect((await res2.json()).error.code).toBe('VALIDATION_ERROR');

    const res3 = await callQuote('core', { price: 1 });
    expect(res3.status).toBe(400);
    expect((await res3.json()).error.code).toBe('VALIDATION_ERROR');
  });

  it('E6 token 누락 -> 401', async () => {
    const res = await callQuote('core', undefined, true);
    expect(res.status).toBe(401);
  });
});
