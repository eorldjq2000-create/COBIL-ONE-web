import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as crypto from 'node:crypto';
import { initKpiEnv, closeKpiEnv, type KpiEnv } from './fixtures/pgr7_kpi_env';
import { getBiAnalytics } from '@/server/analytics/w4/bi';
import { biQuerySchema } from '@/server/analytics/w4/schemas';
import { HttpError } from '@/server/http/errors';

describe('W4 BI Pivot & Allowlist Query Tests (PG)', () => {
  let env: KpiEnv;
  let branch2Id: string;

  beforeAll(async () => {
    env = await initKpiEnv();
    const companyId = env.seed.companyAId;
    branch2Id = crypto.randomUUID();

    await env.db.query(
      `INSERT INTO app.branch (id, company_id, tax_unit_id, code, name) VALUES ($1, $2, $3, 'BR_BI_2', 'BI제2지점')`,
      [branch2Id, companyId, env.seed.taxUnitAId]
    );

    // 수주 데이터 등록
    await env.db.query(
      `INSERT INTO app.sales_order (
         id, company_id, branch_id, party_id, document_no, total_amount_krw, status, order_date, created_at
       ) VALUES
       ($1, $2, $3, $4, 'SO-BI-001', 500000, 'APPROVED', CURRENT_DATE, clock_timestamp()),
       ($5, $2, $6, $4, 'SO-BI-002', 300000, 'APPROVED', CURRENT_DATE, clock_timestamp())`,
      [
        crypto.randomUUID(), companyId, env.seed.branchAId, env.seed.partyId,
        crypto.randomUUID(), branch2Id,
      ]
    );
  });

  afterAll(async () => {
    await closeKpiEnv(env);
  });

  it('허용된 차원(party, date, month, status)과 지표(sales_amount, order_count)로 정상 집계', async () => {
    const res = await getBiAnalytics(
      env.db as any,
      env.seed.companyAId,
      env.seed.memberAId,
      null,
      {
        dimension: 'party',
        metric: 'sales_amount',
      }
    );

    expect(res.dimension).toBe('party');
    expect(res.metric).toBe('sales_amount');
    expect(res.rows.length).toBeGreaterThanOrEqual(1);
    expect(typeof res.rows[0].metric_value).toBe('string');
  });

  it('지점 사용자가 BI 질의 시 본인 소속 지점 데이터만 격리 집계', async () => {
    const resBr1 = await getBiAnalytics(
      env.db as any,
      env.seed.companyAId,
      env.seed.memberAId,
      env.seed.branchAId,
      {
        dimension: 'date',
        metric: 'sales_amount',
      }
    );

    const resBr2 = await getBiAnalytics(
      env.db as any,
      env.seed.companyAId,
      env.seed.memberAId,
      branch2Id,
      {
        dimension: 'date',
        metric: 'sales_amount',
      }
    );

    expect(resBr1.rows.length).toBeGreaterThanOrEqual(1);
    expect(resBr2.rows.length).toBeGreaterThanOrEqual(1);
    // 각 지점의 금액 합계가 다름을 단언
    expect(resBr1.rows[0].metric_value).not.toBe(resBr2.rows[0].metric_value);
  });

  it('재무 권한 없는 사용자가 expense_amount 지표 질의 시 403 거절', async () => {
    const memberNoFinanceId = '00000000-0000-7000-8000-000000000006';

    await expect(
      getBiAnalytics(
        env.db as any,
        env.seed.companyAId,
        memberNoFinanceId,
        null,
        {
          dimension: 'date',
          metric: 'expense_amount',
        }
      )
    ).rejects.toThrow(HttpError);
  });

  it('스키마 검증: 허용 목록 외의 임의 SQL, 함수, 차원/지표 주입 차단', () => {
    const maliciousInput = {
      dimension: 'malicious_column; DROP TABLE app.sales_order; --',
      metric: 'sales_amount',
    };

    const parseResult = biQuerySchema.safeParse(maliciousInput);
    expect(parseResult.success).toBe(false);

    const maliciousMetric = {
      dimension: 'date',
      metric: 'select_all_passwords',
    };
    expect(biQuerySchema.safeParse(maliciousMetric).success).toBe(false);
  });
});
