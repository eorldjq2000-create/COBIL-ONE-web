import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GET as getDashboard } from '../../src/app/api/v2/analytics/dashboard/route';
import { initKpiEnv, closeKpiEnv, type KpiEnv } from './fixtures/pgr7_kpi_env';
import { seedKpiData } from './fixtures/pgr7_kpi_seed';
import { kpiRequest } from './fixtures/pgr7_kpi_req';

describe('PGR7 KPI Dashboard API (/api/v2/analytics/dashboard)', () => {
  let env: KpiEnv;

  beforeAll(async () => {
    env = await initKpiEnv();
    await seedKpiData(env.db, env.seed);
  });

  afterAll(async () => {
    await closeKpiEnv(env);
  });

  it('기본 대시보드 KPI 집계: 수주, 거래처, 생산, 결재, 지출 지표 및 금액 문자열 검증', async () => {
    const res = await getDashboard(kpiRequest(env, 'dashboard'));
    expect(res.status).toBe(200);
    const body = await res.json();

    // 1. 금액 응답이 문자열 및 제외 상태 수주(SO-RECENT-CAN-001) 합계 제외 검증
    expect(typeof body.sales.month_total).toBe('string');
    expect(body.sales.month_count).toBe(1);
    expect(body.sales.month_total).toBe('605000');
    if (body.expenses) {
      expect(typeof body.expenses.month_total).toBe('string');
    }

    // 2. 생산 진행률 (IN_PROGRESS 1건, COMPLETED 1건 -> 총 2건, 50%)
    expect(body.production).toEqual({
      in_progress: 1,
      total: 2,
      pct: 50,
    });

    // 3. 결재 대기
    expect(body.approvals.pending).toBe(1);

    // 4. 상위 거래처 top_parties 5건 이하, 금액 문자열
    expect(Array.isArray(body.top_parties)).toBe(true);
    expect(body.top_parties.length).toBeLessThanOrEqual(5);
    for (const tp of body.top_parties) {
      expect(typeof tp.amount).toBe('string');
    }
  });

  it('재무 권한 없는 사용자 → expenses 빠지고 expenses_hidden true', async () => {
    const res = await getDashboard(kpiRequest(env, 'dashboard', { token: env.tokenNoFinance }));
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.expenses).toBeUndefined();
    expect(body.expenses_hidden).toBe(true);
    expect(body.sales).toBeDefined();
  });

  it('취소 상태 생산 주문은 cancelled_at이 없어도 생산 합계에서 제외한다', async () => {
    await env.db.query(
      `INSERT INTO app.production_order (id, company_id, document_no, item_id, bom_id, planned_quantity, status)
       SELECT gen_random_uuid(), company_id, 'PO-CANCELLED-KFIX1', item_id, bom_id, 1, 'CANCELLED'
       FROM app.production_order WHERE company_id = $1 LIMIT 1`,
      [env.seed.companyAId]
    );
    const res = await getDashboard(kpiRequest(env, 'dashboard'));
    expect(res.status).toBe(200);
    expect((await res.json()).production).toEqual({ in_progress: 1, total: 2, pct: 50 });
  });

  it('영업 권한 없는 사용자 → sales 빠지고 sales_hidden true', async () => {
    const res = await getDashboard(kpiRequest(env, 'dashboard', { token: env.tokenNoSales }));
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.sales).toBeUndefined();
    expect(body.sales_hidden).toBe(true);
    expect(body.expenses).toBeDefined();
  });

  it('지점 한정 사용자 → expenses 숨김 (expenses_hidden true)', async () => {
    // 1) 지점 권한만 보유한 사용자 토큰
    const resToken = await getDashboard(kpiRequest(env, 'dashboard', { token: env.tokenBranchFinance }));
    expect(resToken.status).toBe(200);
    const bodyToken = await resToken.json();
    expect(bodyToken.expenses).toBeUndefined();
    expect(bodyToken.expenses_hidden).toBe(true);

    // 2) x-branch-id 헤더가 전달된 요청
    const resHeader = await getDashboard(kpiRequest(env, 'dashboard', { branchId: env.seed.branchAId }));
    expect(resHeader.status).toBe(200);
    const bodyHeader = await resHeader.json();
    expect(bodyHeader.expenses).toBeUndefined();
    expect(bodyHeader.expenses_hidden).toBe(true);
  });

  it('다른 회사 데이터 안 보임 (테넌트 격리)', async () => {
    const res = await getDashboard(kpiRequest(env, 'dashboard', {
      token: env.tokenB,
      companyId: env.seed.companyBId,
    }));
    expect(res.status).toBe(200);
    const body = await res.json();

    // 회사 A의 생산, 결재, 거래처 지표가 회사 B에 노출되지 않음
    expect(body.production).toEqual({ in_progress: 0, total: 0, pct: 0 });
    expect(body.approvals.pending).toBe(0);
  });

  it('생산 진행률 0 건일 때 pct = 0', async () => {
    const res = await getDashboard(kpiRequest(env, 'dashboard', {
      token: env.tokenB,
      companyId: env.seed.companyBId,
    }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.production).toEqual({ in_progress: 0, total: 0, pct: 0 });
  });
});
