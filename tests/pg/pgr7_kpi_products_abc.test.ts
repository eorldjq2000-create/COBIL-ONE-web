import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GET as getProducts } from '../../src/app/api/v2/analytics/products/route';
import { GET as getAbc } from '../../src/app/api/v2/analytics/abc/route';
import { initKpiEnv, closeKpiEnv, type KpiEnv } from './fixtures/pgr7_kpi_env';
import { seedKpiData, type SeededKpiData } from './fixtures/pgr7_kpi_seed';
import { kpiRequest } from './fixtures/pgr7_kpi_req';
import { seedProductComparisons } from './fixtures/pgr7_kpi_products_seed';
import { legacyAbcFromSeed } from './fixtures/pgr7_kpi_legacy';

describe('PGR7 KPI Products & ABC API', () => {
  let env: KpiEnv;
  let kpi: SeededKpiData;
  let companyBItemId: string;

  beforeAll(async () => {
    env = await initKpiEnv();
    kpi = await seedKpiData(env.db, env.seed);
    ({ companyBItemId } = await seedProductComparisons(env.db, env.seed, kpi));
  });

  afterAll(async () => {
    await closeKpiEnv(env);
  });

  it('제품별 매출·수량 집계 및 취소 수주 제외 실제 값 단언', async () => {
    const res = await getProducts(kpiRequest(env, 'products?days=90'));
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(Array.isArray(body.products)).toBe(true);
    expect(body.products.length).toBe(3);

    // 유효 품목별 실제 값 단언 (취소 수주 SO-RECENT-CAN-001의 550,000원이 합산되지 않음)
    const itemA = body.products.find((p: any) => p.product_id === kpi.itemAId);
    expect(itemA).toBeDefined();
    expect(itemA.sales_amount).toBe('330000');
    expect(itemA.total_qty).toBe(10);
    expect(itemA.sales_amount).not.toBe('880000'); // 330,000 + 550,000 = 880,000 불포함 확인

    const itemB = body.products.find((p: any) => p.product_id === kpi.itemBId);
    expect(itemB).toBeDefined();
    expect(itemB.sales_amount).toBe('220000');
    expect(itemB.total_qty).toBe(5);

    const itemC = body.products.find((p: any) => p.product_id === kpi.itemCId);
    expect(itemC).toBeDefined();
    expect(itemC.sales_amount).toBe('55000');
    expect(itemC.total_qty).toBe(2);

    // 전체 품목 매출 합계 단언 (330k + 220k + 55k = 605,000원)
    const totalSum = body.products.reduce((acc: bigint, p: any) => acc + BigInt(p.sales_amount), 0n);
    expect(totalSum.toString()).toBe('605000');
  });

  it('다른 회사 데이터 안 보임 (테넌트 격리): 회사 B로 조회 시 회사 A 제품 데이터 미노출', async () => {
    const res = await getProducts(kpiRequest(env, 'products?days=90', {
      token: env.tokenB,
      companyId: env.seed.companyBId,
    }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.products).toEqual([{
      product_id: companyBItemId,
      product_name: '회사 B 전용 품목',
      sales_amount: '48888',
      total_qty: 2,
    }]);

    const hasCompanyA = body.products.some(
      (p: any) => [kpi.itemAId, kpi.itemBId, kpi.itemCId].includes(p.product_id)
    );
    expect(hasCompanyA).toBe(false);
  });

  it.each([90, 180, 365])('ABC 옛 경로와 API parity: days=%i (정규화·제외 후 제품 합산)', async (days) => {
    const legacyResult = await legacyAbcFromSeed(env.db, env.seed.companyAId, days);
    expect(legacyResult).toHaveLength(3);
    const res = await getAbc(kpiRequest(env, `abc?days=${days}`));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.items).toEqual(legacyResult);
    expect(body.data).toEqual(legacyResult);
  });
});
