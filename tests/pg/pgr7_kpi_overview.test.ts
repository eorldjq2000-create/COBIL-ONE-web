import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GET as getOverview } from '../../src/app/api/v2/analytics/overview/route';
import { initKpiEnv, closeKpiEnv, type KpiEnv } from './fixtures/pgr7_kpi_env';
import { seedKpiData } from './fixtures/pgr7_kpi_seed';
import { kpiRequest } from './fixtures/pgr7_kpi_req';

describe('PGR7 KPI Overview API (/api/v2/analytics/overview)', () => {
  let env: KpiEnv;

  beforeAll(async () => {
    env = await initKpiEnv();
    await seedKpiData(env.db, env.seed);
  });

  afterAll(async () => {
    await closeKpiEnv(env);
  });

  it('월 경계 KST: UTC 2026-04-30 16:00(=KST 2026-05-01 01:00) 건이 5월에 포함되고 4월엔 제외됨', async () => {
    const resMay = await getOverview(kpiRequest(env, 'overview?month=2026-05'));
    expect(resMay.status).toBe(200);
    const bodyMay = await resMay.json();

    expect(bodyMay.month).toBe('2026-05');
    expect(bodyMay.sales.count).toBe(2);
    expect(bodyMay.sales.total).toBe('1100000');
    expect(bodyMay.days_in_month).toBe(31);

    const day1 = bodyMay.daily.find((d: { date: string }) => d.date === '2026-05-01');
    expect(day1).toBeDefined();
    expect(day1.sales).toBe('880000');

    const resApr = await getOverview(kpiRequest(env, 'overview?month=2026-04'));
    expect(resApr.status).toBe(200);
    const bodyApr = await resApr.json();

    expect(bodyApr.month).toBe('2026-04');
    expect(bodyApr.sales.count).toBe(0);
    expect(bodyApr.sales.total).toBe('0');
  });

  it('취소/반려 수주 제외: CANCELLED 및 cancelled_at 수주는 매출 합계에서 제외', async () => {
    const res = await getOverview(kpiRequest(env, 'overview?month=2026-05'));
    const body = await res.json();

    // seed에는 SO-1(88만), SO-2(22만), CANCELLED(55만), REJECTED(33만) 등록됨 -> 유효 2건 (1,100,000원)
    expect(body.sales.count).toBe(2);
    expect(body.sales.total).toBe('1100000');
  });

  it('금액 응답이 문자열 (sales.total, expenses.total, daily.sales, daily.expenses)', async () => {
    const res = await getOverview(kpiRequest(env, 'overview?month=2026-05'));
    const body = await res.json();

    expect(typeof body.sales.total).toBe('string');
    if (body.expenses) {
      expect(typeof body.expenses.total).toBe('string');
    }
    for (const d of body.daily) {
      expect(typeof d.sales).toBe('string');
      if (d.expenses !== undefined) {
        expect(typeof d.expenses).toBe('string');
      }
    }
  });

  it('재무 권한 없는 사용자 → expenses 빠지고 expenses_hidden true', async () => {
    const res = await getOverview(kpiRequest(env, 'overview?month=2026-05', { token: env.tokenNoFinance }));
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.expenses).toBeUndefined();
    expect(body.expenses_hidden).toBe(true);
    for (const d of body.daily) {
      expect(d.expenses).toBeUndefined();
    }
  });

  it('지점 한정 사용자 → expenses 숨김', async () => {
    const res = await getOverview(kpiRequest(env, 'overview?month=2026-05', { token: env.tokenBranchFinance }));
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.expenses).toBeUndefined();
    expect(body.expenses_hidden).toBe(true);
  });

  it('다른 회사 데이터 안 보임 (테넌트 격리): 회사 B로 조회 시 회사 A 데이터 노출 차단', async () => {
    const res = await getOverview(kpiRequest(env, 'overview?month=2026-05', {
      token: env.tokenB,
      companyId: env.seed.companyBId,
    }));
    expect(res.status).toBe(200);
    const body = await res.json();

    // 회사 A의 5월 수주(1,100,000원, 2건)가 회사 B에 합산되지 않고, 회사 B 자체 수주(1건, 10,999,998원)만 조회됨
    expect(body.sales.count).toBe(1);
    expect(body.sales.total).toBe('10999998');
    expect(body.expenses).toEqual({ total: '0', count: 0 });
    expect(body.daily.every((day: { expenses: string }) => day.expenses === '0')).toBe(true);
  });
});
