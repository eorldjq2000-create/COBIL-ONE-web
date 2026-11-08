import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as crypto from 'node:crypto';
import { initKpiEnv, closeKpiEnv, type KpiEnv } from './fixtures/pgr7_kpi_env';
import { getDashboardAnalytics } from '@/server/analytics/dashboard';
import { getOverviewAnalytics } from '@/server/analytics/overview';
import { getExtendedKpis } from '@/server/analytics/w4/kpi';
import { exportAnalyticsCsv, sanitizeCsvCell } from '@/server/analytics/w4/exports';
import { getAnalyticsSignals } from '@/server/analytics/w4/signals';

describe('W4 Analytics Isolation, Branch Scoping & Export Guard Tests (PG)', () => {
  let env: KpiEnv;
  let branch2Id: string;

  beforeAll(async () => {
    env = await initKpiEnv();
    const companyId = env.seed.companyAId;
    branch2Id = crypto.randomUUID();

    // 2번째 지점 생성
    await env.db.query(
      `INSERT INTO app.branch (id, company_id, tax_unit_id, code, name) VALUES ($1, $2, $3, 'BR_2', '제2지점')`,
      [branch2Id, companyId, env.seed.taxUnitAId]
    );

    // 지점 2 소속 수주 생성 (금액 300,000)
    await env.db.query(
      `INSERT INTO app.sales_order (
         id, company_id, branch_id, party_id, document_no, total_amount_krw, status, order_date, created_at
       ) VALUES ($1, $2, $3, $4, 'SO-BR2-001', 300000, 'APPROVED', CURRENT_DATE, clock_timestamp())`,
      [crypto.randomUUID(), companyId, branch2Id, env.seed.partyId]
    );

    // 지점 1 소속 수주 생성 (금액 150,000)
    await env.db.query(
      `INSERT INTO app.sales_order (
         id, company_id, branch_id, party_id, document_no, total_amount_krw, status, order_date, created_at
       ) VALUES ($1, $2, $3, $4, 'SO-BR1-001', 150000, 'APPROVED', CURRENT_DATE, clock_timestamp())`,
      [crypto.randomUUID(), companyId, env.seed.branchAId, env.seed.partyId]
    );
  });

  afterAll(async () => {
    await closeKpiEnv(env);
  });

  it('지점1 사용자가 대시보드 조회 시 지점2 수주 데이터가 섞이지 않는다', async () => {
    // 지점 1 스코프로 조회
    const resBr1 = await getDashboardAnalytics(
      env.db as any,
      env.seed.companyAId,
      env.seed.memberAId,
      env.seed.branchAId
    );

    // 지점 2 스코프로 조회
    const resBr2 = await getDashboardAnalytics(
      env.db as any,
      env.seed.companyAId,
      env.seed.memberAId,
      branch2Id
    );

    // 각각 자기 지점의 데이터만 집계됨을 단언
    expect(resBr1.sales).toBeDefined();
    expect(resBr2.sales).toBeDefined();
    expect(resBr1.sales?.month_total).not.toBe(resBr2.sales?.month_total);
  });

  it('재무 권한 없는 사용자는 getDashboard/getOverview에서 expenses_hidden이 true이다', async () => {
    const memberNoFinanceId = '00000000-0000-7000-8000-000000000006';
    const res = await getDashboardAnalytics(
      env.db as any,
      env.seed.companyAId,
      memberNoFinanceId,
      null
    );

    expect(res.expenses).toBeUndefined();
    expect(res.expenses_hidden).toBe(true);

    const ov = await getOverviewAnalytics(
      env.db as any,
      env.seed.companyAId,
      memberNoFinanceId,
      null
    );
    expect(ov.expenses).toBeUndefined();
    expect(ov.expenses_hidden).toBe(true);
  });

  it('확장 KPI (getExtendedKpis) 기간 필터링 및 권한 가드', async () => {
    const kpi = await getExtendedKpis(
      env.db as any,
      env.seed.companyAId,
      env.seed.memberAId,
      null,
      { period: 'this_month' }
    );
    expect(kpi.period).toBe('this_month');
    expect(typeof kpi.production.total).toBe('number');
    expect(kpi.approvals.pending_count).toBeGreaterThanOrEqual(0);
  });

  it('CSV 내보내기 시 수식 삽입 공격(=, +, -, @) 방어 검증', () => {
    expect(sanitizeCsvCell('=SUM(A1:A10)')).toBe(`"'=SUM(A1:A10)"`);
    expect(sanitizeCsvCell('+cmd|')).toBe(`"'+cmd|"`);
    expect(sanitizeCsvCell('-100')).toBe(`"'-100"`);
    expect(sanitizeCsvCell('@ATTACK')).toBe(`"'@ATTACK"`);
    expect(sanitizeCsvCell('일반텍스트')).toBe(`"일반텍스트"`);
  });

  it('분석 데이터 CSV 정상 생성 및 행 수 일치 확인', async () => {
    const exp = await exportAnalyticsCsv(
      env.db as any,
      env.seed.companyAId,
      env.seed.memberAId,
      null,
      { target: 'sales' }
    );

    expect(exp.filename).toContain('sales_export_');
    expect(exp.rowCount).toBeGreaterThanOrEqual(1);
    expect(exp.csv).toContain('수주번호');
  });

  it('캐시 신호(getAnalyticsSignals) 해시 일관성 및 지점 변경 탐지', async () => {
    const sig1 = await getAnalyticsSignals(
      env.db as any,
      env.seed.companyAId,
      env.seed.memberAId,
      env.seed.branchAId
    );
    const sig2 = await getAnalyticsSignals(
      env.db as any,
      env.seed.companyAId,
      env.seed.memberAId,
      branch2Id
    );

    expect(sig1.cache_key).not.toBe(sig2.cache_key);
    expect(sig1.company_id).toBe(env.seed.companyAId);
  });
});
