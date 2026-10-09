import { describe, it, expect, vi } from 'vitest';
import { resolveOrderPricing, type OrderPricingItemInput } from './orderPricing';

describe('orderPricing.contract — 계약 기간 수주 단가 연동 시험 (C1-7 PRD)', () => {
  const company_code = 'COMP_TEST';
  const client_id = 'CLIENT_001';
  const mockClientSnap = { exists: true, data: () => ({ is_deleted: false, status: 'ACTIVE' }) };
  const master = new Map([['item_1', 1500]]);
  const itemsMap = new Map([['item_1', { id: 'item_1', sku_code: 'SKU-001' }]]);

  // 계약 전환 시 생성되는 단가표 구조: 이전 기간(v1) -> 계약 기간(v2) -> 재적용 기간(v3)
  const contractPriceDoc = {
    periods: [
      {
        version: 1,
        unit_price: 4800,
        valid_from: '2026-01-01',
        valid_to: '2026-10-09',
      },
      {
        version: 2,
        unit_price: 10000,
        valid_from: '2026-10-10',
        valid_to: '2027-10-09',
        contract_id: 'CTR_20261010_001',
        contract_no: 'SC-20261010-001',
      },
      {
        version: 3,
        unit_price: 4800,
        valid_from: '2027-10-10',
        valid_to: null,
        resumed_by_contract: 'CTR_20261010_001',
      },
    ],
  };

  const createMockDb = (priceDocData: any = null) => {
    const mockTransaction = {
      get: vi.fn().mockImplementation(async (ref: any) => {
        if (ref.path?.includes('Clients')) return mockClientSnap;
        if (ref.path?.includes('ClientPrices')) return { id: ref.id, exists: Boolean(priceDocData), data: () => priceDocData };
        return { exists: false };
      }),
      set: vi.fn(),
      update: vi.fn(),
    };
    const mockDb = {
      collection: vi.fn().mockImplementation((colName: string) => ({
        doc: vi.fn().mockImplementation((id: string) => ({
          id,
          path: `Companies/${company_code}/${colName}/${id}`,
          collection: vi.fn().mockImplementation((subColName: string) => ({
            doc: vi.fn().mockImplementation((subId: string) => ({
              id: subId,
              path: `Companies/${company_code}/${colName}/${id}/${subColName}/${subId}`,
            })),
          })),
        })),
      })),
    };
    return { mockDb: mockDb as any, mockTransaction: mockTransaction as any };
  };

  const runPricingAtDate = (items: OrderPricingItemInput[], targetDateKst: string, docData: any = contractPriceDoc) => {
    const { mockDb, mockTransaction } = createMockDb(docData);
    const result = resolveOrderPricing({
      company_code,
      client_id,
      items,
      transaction: mockTransaction,
      db: mockDb,
      masterPrices: master,
      companyItemsMap: itemsMap,
      todayKst: targetDateKst,
      userAuth: { role: 'staff' },
    });
    return { result, mockTransaction };
  };

  it('① 계약이 만든 기간(contract_id 있음)이 있는 날 수주 → price_source: PRICE_LIST 및 계약 단가 적용', async () => {
    // 1) 계약 시작일 당일(2026-10-10) 수주
    const resStart = await runPricingAtDate([{ item_id: 'item_1', item_name: '특수 센서', quantity: 5 }], '2026-10-10').result;
    expect(resStart.needsPriceApproval).toBe(false);
    expect(resStart.itemsToSave[0].price).toBe(10000);
    expect(resStart.itemsToSave[0].price_source).toBe('PRICE_LIST');
    expect(resStart.itemsToSave[0].price_list_version).toBe(2);
    expect(resStart.totalSupplyAmount).toBe(50000);

    // 2) 계약 중간 일자(2027-03-15) 수주
    const resMid = await runPricingAtDate([{ item_id: 'item_1', item_name: '특수 센서', quantity: 2 }], '2027-03-15').result;
    expect(resMid.itemsToSave[0].price).toBe(10000);
    expect(resMid.itemsToSave[0].price_source).toBe('PRICE_LIST');
    expect(resMid.itemsToSave[0].price_list_version).toBe(2);

    // 3) 계약 종료일 당일(2027-10-09) 수주 - 종료일 포함 규칙 확인
    const resEnd = await runPricingAtDate([{ item_id: 'item_1', item_name: '특수 센서', quantity: 1 }], '2027-10-09').result;
    expect(resEnd.itemsToSave[0].price).toBe(10000);
    expect(resEnd.itemsToSave[0].price_source).toBe('PRICE_LIST');
    expect(resEnd.itemsToSave[0].price_list_version).toBe(2);
  });

  it('② 계약 종료일 다음 날 수주 → 계약 단가 아님 (재적용 기간 단가 적용)', async () => {
    // 계약 종료일 다음 날(2027-10-10) 수주 -> 계약 단가(10000)가 아닌 재적용 단가(4800, v3)가 적용되어야 함
    const resNextDay = await runPricingAtDate([{ item_id: 'item_1', item_name: '특수 센서', quantity: 10 }], '2027-10-10').result;
    expect(resNextDay.needsPriceApproval).toBe(false);
    expect(resNextDay.itemsToSave[0].price).not.toBe(10000);
    expect(resNextDay.itemsToSave[0].price).toBe(4800);
    expect(resNextDay.itemsToSave[0].price_source).toBe('PRICE_LIST');
    expect(resNextDay.itemsToSave[0].price_list_version).toBe(3);
    expect(resNextDay.totalSupplyAmount).toBe(48000);
  });

  it('②-추가: 재적용 기간이 없는 경우 계약 종료일 다음 날 수주 → 계약 단가 아님 (마스터 단가 fallback)', async () => {
    // 재적용 기간이 없고 계약만 종료된 단가표 문서
    const expiredOnlyDoc = {
      periods: [
        {
          version: 2,
          unit_price: 10000,
          valid_from: '2026-10-10',
          valid_to: '2027-10-09',
          contract_id: 'CTR_20261010_001',
          contract_no: 'SC-20261010-001',
        },
      ],
    };
    const res = await runPricingAtDate([{ item_id: 'item_1', item_name: '특수 센서', quantity: 1 }], '2027-10-10', expiredOnlyDoc).result;
    expect(res.itemsToSave[0].price).not.toBe(10000);
    expect(res.itemsToSave[0].price).toBe(1500);
    expect(res.itemsToSave[0].price_source).toBe('MASTER');
  });
});
