import { describe, it, expect, vi } from 'vitest';
import { resolveOrderPricing, PriceChangedError, ClientNotFoundError, type OrderPricingItemInput } from './orderPricing';

describe('orderPricing — 수주 단가 판정 및 검증 로직', () => {
  const company_code = 'COMP_TEST';
  const client_id = 'CLIENT_001';
  const todayKst = '2026-10-03';
  const mockClientSnap = { exists: true, data: () => ({ is_deleted: false, status: 'ACTIVE' }) };
  const master = new Map([['item_1', 1500]]);
  const itemsMap = new Map([['item_1', { id: 'item_1', sku_code: 'SKU-001' }]]);
  const doc = (version: number, unit_price: number, valid_to: string | null = null) => ({
    periods: [{ version, unit_price, valid_from: '2026-10-01', valid_to }],
  });

  const createMockDb = (priceDocData: any = null, clientData: any = mockClientSnap) => {
    const mockTransaction = {
      get: vi.fn().mockImplementation(async (ref: any) => {
        if (ref.path?.includes('Clients')) return clientData;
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

  type RunOpts = { priceDoc?: any; role?: string; master?: Map<string, number>; map?: Map<string, any>; client?: any };
  const run = (items: OrderPricingItemInput[], o: RunOpts = {}) => {
    const { mockDb, mockTransaction } = createMockDb(o.priceDoc ?? null, o.client);
    const result = resolveOrderPricing({
      company_code, client_id: o.client ? 'NON_EXISTENT' : client_id, items, transaction: mockTransaction, db: mockDb,
      masterPrices: o.master ?? master, companyItemsMap: o.map ?? itemsMap, todayKst, userAuth: { role: o.role ?? 'staff' },
    });
    return { result, mockTransaction };
  };

  it('거래처가 비활성 또는 삭제 상태이면 ClientNotFoundError (Review #6)', async () => {
    const { result, mockTransaction } = run(
      [{ item_name: '상품', quantity: 1 }],
      { client: { exists: true, data: () => ({ is_deleted: true }) }, master: new Map(), map: new Map() }
    );
    await expect(result).rejects.toThrow(ClientNotFoundError);
    expect(mockTransaction.set).not.toHaveBeenCalled();
  });

  it('단가표 유효 기간 단가 적용 시 PRICE_LIST 출처 및 승인 불필요', async () => {
    const res = await run([{ item_id: 'item_1', item_name: '센서 A', quantity: 10 }], { priceDoc: doc(2, 1200) }).result;
    expect(res.needsPriceApproval).toBe(false);
    expect(res.itemsToSave[0].price).toBe(1200);
    expect(res.itemsToSave[0].price_source).toBe('PRICE_LIST');
    expect(res.itemsToSave[0].price_list_version).toBe(2);
    expect(res.totalSupplyAmount).toBe(12000);
    expect(res.totalVat).toBe(1200);
    expect(res.totalOrderAmount).toBe(13200);
  });

  it('클라이언트의 expected_price 가 서버 단가와 다르면 PRICE_CHANGED 409 (Review #1)', async () => {
    const line = { item_id: 'item_1', item_name: '센서 A', quantity: 10, expected_price: 1200, price_list_version: 2 };
    const { result, mockTransaction } = run([line], { priceDoc: doc(3, 1300) });
    await expect(result).rejects.toThrow(PriceChangedError);
    expect(mockTransaction.set).not.toHaveBeenCalled();
    expect(mockTransaction.update).not.toHaveBeenCalled();
  });

  it('단가표가 없을 때 마스터 가격 적용 (MASTER)', async () => {
    const res = await run([{ item_id: 'item_1', item_name: '센서 A', quantity: 2 }]).result;
    expect(res.needsPriceApproval).toBe(false);
    expect(res.itemsToSave[0].price).toBe(1500);
    expect(res.itemsToSave[0].price_source).toBe('MASTER');
  });

  it('직원이 단가를 임의 변경하면 MANUAL 및 needsPriceApproval = true', async () => {
    const res = await run([{ item_id: 'item_1', item_name: '센서 A', quantity: 2, price: 1000 }]).result;
    expect(res.needsPriceApproval).toBe(true);
    expect(res.itemsToSave[0].price).toBe(1000);
    expect(res.itemsToSave[0].price_source).toBe('MANUAL');
  });

  it('대표(master)나 관리자(admin)가 단가를 임의 변경하면 즉시 승인(needsPriceApproval = false)', async () => {
    const res = await run([{ item_id: 'item_1', item_name: '센서 A', quantity: 2, price: 1000 }], { role: 'admin' }).result;
    expect(res.needsPriceApproval).toBe(false);
    expect(res.itemsToSave[0].price).toBe(1000);
  });

  it('직원이 임의 단가를 보내면 출처는 서버가 MANUAL로 정하고 승인 필요', async () => {
    const line = { item_id: 'item_1', item_name: '센서 A', quantity: 2, price: 990 };
    const res = await run([line], { map: new Map() }).result;
    expect(res.needsPriceApproval).toBe(true);
    expect(res.itemsToSave[0].price).toBe(990);
    expect(res.itemsToSave[0].price_source).toBe('MANUAL');
  });

  it('자체 품목코드(F 키) 품목 정상 단가표 매핑', async () => {
    const res = await run([{ item_name: '볼트 9mm', price_key: 'BOLT-9', quantity: 100 }], { priceDoc: doc(1, 450), master: new Map(), map: new Map() }).result;
    expect(res.needsPriceApproval).toBe(false);
    expect(res.itemsToSave[0].price).toBe(450);
    expect(res.itemsToSave[0].price_source).toBe('PRICE_LIST');
    expect(res.itemsToSave[0].price_key).toBe('F:BOLT-9');
  });

  it('종료된 단가표 기간은 무시하고 마스터가 적용된다', async () => {
    const res = await run([{ item_id: 'item_1', item_name: '센서 A', quantity: 1 }], { priceDoc: doc(1, 700, '2026-10-02') }).result;
    expect(res.itemsToSave[0].price).toBe(1500);
    expect(res.itemsToSave[0].price_source).toBe('MASTER');
  });

  it('단가표가 있으면 마스터가를 보내도 period.unit_price·PRICE_LIST로 교정, 그 밖의 값이면 MANUAL 승인 대기', async () => {
    const base = { item_id: 'item_1', item_name: '센서 A', quantity: 1 };
    const same = await run([{ ...base, price: 1500 }], { priceDoc: doc(2, 1200) }).result;
    expect([same.needsPriceApproval, same.itemsToSave[0].price_source, same.itemsToSave[0].price]).toEqual([false, 'PRICE_LIST', 1200]);
    const other = await run([{ ...base, price: 1100 }], { priceDoc: doc(2, 1200) }).result;
    expect([other.needsPriceApproval, other.itemsToSave[0].price_source, other.itemsToSave[0].list_price]).toEqual([true, 'MANUAL', 1200]);
  });
});
