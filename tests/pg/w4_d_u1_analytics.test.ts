import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GET as getOverview } from '../../src/app/api/v2/analytics/overview/route';
import { initKpiEnv, closeKpiEnv, type KpiEnv } from './fixtures/pgr7_kpi_env';
import { seedKpiData } from './fixtures/pgr7_kpi_seed';
import { kpiRequest } from './fixtures/pgr7_kpi_req';

describe('W4 D-U1: Analytics Overview Endpoint Contract (PG)', () => {
  let env: KpiEnv;

  beforeAll(async () => {
    env = await initKpiEnv();
    await seedKpiData(env.db, env.seed);
  });

  afterAll(async () => {
    await closeKpiEnv(env);
  });

  it('D-U1 UI 필수 필드(month, sales, days_in_month, current_day, daily) 일관성 검증', async () => {
    const res = await getOverview(kpiRequest(env, 'overview?month=2026-05'));
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.month).toBe('2026-05');
    expect(body.sales).toBeDefined();
    expect(typeof body.sales.total).toBe('string');
    expect(typeof body.sales.count).toBe('number');
    expect(body.sales.count).toBe(2);
    expect(body.sales.total).toBe('1100000');
    expect(typeof body.days_in_month).toBe('number');
    expect(typeof body.current_day).toBe('number');
    expect(Array.isArray(body.daily)).toBe(true);
    expect(body.daily.length).toBe(31);
  });

  it('x-company-id 누락 시 400 거부 검증', async () => {
    const req = new Request('http://localhost/api/v2/analytics/overview', {
      method: 'GET',
      headers: {
        authorization: `Bearer ${env.tokenA}`,
      },
    });
    const res = await getOverview(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error?.message).toContain('x-company-id');
  });

  it('재무 조회 권한 없는 사용자의 expenses_hidden 플래그 검증', async () => {
    const res = await getOverview(
      kpiRequest(env, 'overview?month=2026-05', { token: env.tokenNoFinance })
    );
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.expenses).toBeUndefined();
    expect(body.expenses_hidden).toBe(true);
  });

  it('지점 한정 사용자 조회 시 expenses 숨김 플래그 검증', async () => {
    const res = await getOverview(
      kpiRequest(env, 'overview?month=2026-05', { token: env.tokenBranchFinance })
    );
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.expenses).toBeUndefined();
    expect(body.expenses_hidden).toBe(true);
  });
});
