import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { initTestDb, cleanupTestDb, adminConfig, TestEnv } from './fixtures/pgr3_0_fixture';
import { calculateQuote } from '@/server/billing/quote';

describe('W4-B-S Quote: 금액 견적 및 가격 무결성 테스트', () => {
  let env: TestEnv;
  let client: Client;

  beforeAll(async () => {
    env = await initTestDb('w4_quote');
    client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();

    // 회사 A에 10% 부가세 코드 삽입
    await client.query(
      `INSERT INTO app.tax_code (id, company_id, code, name, rate, deductible, valid_from, source)
       VALUES ($1, $2, 'VAT10', '부가가치세 10%', 0.1, true, '2020-01-01', 'system')`,
      [crypto.randomUUID(), env.seed.companyAId]
    );
  });

  afterAll(async () => {
    if (client) await client.end();
    await cleanupTestDb(env?.testDbName);
  });

  it('1. 정상 플랜 버전과 부가세 10% 적용 견적 산출 (DB 기반 계산)', async () => {
    const compId = env.seed.companyAId;
    const planId = crypto.randomUUID();

    await client.query(
      `INSERT INTO app.plan_version (id, company_id, plan_code, version_no, price_krw, features, valid_from)
       VALUES ($1, $2, 'BIZ_FLAT', 1, 100000, '{"maxStaff": 10, "maxLists": 1000}', '2026-01-01')`,
      [planId, compId]
    );

    const quote = await calculateQuote(client as any, compId, {
      planVersionId: planId,
      seats: 5,
      startsOn: '2026-03-01',
      endsOn: '2026-03-31',
    });

    expect(quote).toEqual({
      companyId: compId,
      planVersionId: planId,
      seats: 5,
      startsOn: '2026-03-01',
      endsOn: '2026-03-31',
      currency: 'KRW',
      amountKrw: '100000',
      taxAmountKrw: '10000',
      totalKrw: '110000',
    });
  });

  it('2. 좌석당 과금 플랜(per_seat_price_krw)인 경우 seats 곱 연산 및 10진 문자열 확인', async () => {
    const compId = env.seed.companyAId;
    const planId = crypto.randomUUID();

    await client.query(
      `INSERT INTO app.plan_version (id, company_id, plan_code, version_no, price_krw, features, valid_from)
       VALUES ($1, $2, 'PER_SEAT_PLAN', 1, 0, '{"per_seat_price_krw": 15000, "maxStaff": 20}', '2026-01-01')`,
      [planId, compId]
    );

    const quote = await calculateQuote(client as any, compId, {
      planVersionId: planId,
      seats: 4,
      startsOn: '2026-03-01',
      endsOn: '2026-03-31',
    });

    // 15,000 * 4 = 60,000 KRW, tax: 6,000 KRW, total: 66,000 KRW
    expect(quote.amountKrw).toBe('60000');
    expect(quote.taxAmountKrw).toBe('6000');
    expect(quote.totalKrw).toBe('66000');
  });

  it('3. 입력에 price_krw·amount·discount 등 변조 필드가 들어오면 Zod strict 거부', async () => {
    const compId = env.seed.companyAId;
    const planId = crypto.randomUUID();

    await expect(
      calculateQuote(client as any, compId, {
        planVersionId: planId,
        seats: 5,
        startsOn: '2026-03-01',
        endsOn: '2026-03-31',
        price_krw: 100, // 변조 시도
      } as any)
    ).rejects.toThrow();
  });

  it('4. 허용 한도(maxStaff)를 초과하는 좌석 요청 시 QUOTE_UNAVAILABLE 거부', async () => {
    const compId = env.seed.companyAId;
    const planId = crypto.randomUUID();

    await client.query(
      `INSERT INTO app.plan_version (id, company_id, plan_code, version_no, price_krw, features, valid_from)
       VALUES ($1, $2, 'LIMITED_PLAN', 1, 50000, '{"maxStaff": 3}', '2026-01-01')`,
      [planId, compId]
    );

    await expect(
      calculateQuote(client as any, compId, {
        planVersionId: planId,
        seats: 5, // 한도 초과
        startsOn: '2026-03-01',
        endsOn: '2026-03-31',
      })
    ).rejects.toMatchObject({ code: 'QUOTE_UNAVAILABLE' });
  });

  it('5. 유효 기간(valid_to)이 지난 플랜은 QUOTE_UNAVAILABLE 거부', async () => {
    const compId = env.seed.companyAId;
    const planId = crypto.randomUUID();

    await client.query(
      `INSERT INTO app.plan_version (id, company_id, plan_code, version_no, price_krw, features, valid_from, valid_to)
       VALUES ($1, $2, 'PAST_PLAN', 1, 50000, '{"maxStaff": 10}', '2026-01-01', '2026-01-31')`,
      [planId, compId]
    );

    await expect(
      calculateQuote(client as any, compId, {
        planVersionId: planId,
        seats: 2,
        startsOn: '2026-02-01',
        endsOn: '2026-02-28',
      })
    ).rejects.toMatchObject({ code: 'QUOTE_UNAVAILABLE' });
  });

  it('6. 다른 회사의 plan_version은 조회 불가 (QUOTE_UNAVAILABLE / 격리)', async () => {
    const compA = env.seed.companyAId;
    const compB = env.seed.companyBId;
    const planId = crypto.randomUUID();

    await client.query(
      `INSERT INTO app.plan_version (id, company_id, plan_code, version_no, price_krw, features, valid_from)
       VALUES ($1, $2, 'COMP_B_PLAN', 1, 70000, '{"maxStaff": 10}', '2026-01-01')`,
      [planId, compB]
    );

    await expect(
      calculateQuote(client as any, compA, {
        planVersionId: planId,
        seats: 2,
        startsOn: '2026-03-01',
        endsOn: '2026-03-31',
      })
    ).rejects.toMatchObject({ code: 'QUOTE_UNAVAILABLE' });
  });

  it('7. 세무 정책(세율)이 전혀 없는 경우 임의 세율을 적용하지 않고 QUOTE_UNAVAILABLE 거부', async () => {
    const compNoTax = crypto.randomUUID();
    await client.query(`INSERT INTO app.company (id, company_code, legal_name) VALUES ($1, 'NO_TAX', '무세율회사')`, [compNoTax]);
    const planId = crypto.randomUUID();

    await client.query(
      `INSERT INTO app.plan_version (id, company_id, plan_code, version_no, price_krw, features, valid_from)
       VALUES ($1, $2, 'NO_TAX_PLAN', 1, 50000, '{"maxStaff": 10}', '2026-01-01')`,
      [planId, compNoTax]
    );

    await expect(
      calculateQuote(client as any, compNoTax, {
        planVersionId: planId,
        seats: 2,
        startsOn: '2026-03-01',
        endsOn: '2026-03-31',
      })
    ).rejects.toMatchObject({ code: 'QUOTE_UNAVAILABLE' });
  });
});
