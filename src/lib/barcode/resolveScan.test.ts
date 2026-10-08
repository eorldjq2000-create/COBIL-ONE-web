import { describe, it, expect } from 'vitest';
import { resolveScan, WarehouseNotFoundError } from './resolveScan';
import type { BranchUser } from '@/lib/branch/branchScope';

function createMockDb(opts: {
  isolation?: boolean;
  warehouses?: Array<{ id: string; list_name?: string; branch_uid?: string; is_deleted?: boolean }>;
  itemsByWh?: Record<string, Array<{ id: string; sku_code: string; item_name?: string; quantity?: number; unit?: string; is_deleted?: boolean }>>;
}) {
  const isolation = opts.isolation ?? false;
  const whs = opts.warehouses ?? [];
  const itemsMap = opts.itemsByWh ?? {};

  return {
    collection: (col: string) => ({
      doc: () => ({
        get: async () => ({ exists: true, data: () => ({ branch_isolation: isolation }) }),
        collection: (subCol: string) => {
          if (subCol === 'Inventory_Lists') {
            return {
              limit: () => ({
                get: async () => ({ docs: whs.map((w) => ({ id: w.id, data: () => ({ ...w }) })) }),
              }),
              doc: (whId: string) => {
                const found = whs.find((w) => w.id === whId);
                return {
                  get: async () => ({
                    exists: Boolean(found),
                    id: whId,
                    data: () => (found ? { ...found } : undefined),
                  }),
                };
              },
            };
          }
          return {
            doc: (whId: string) => ({
              collection: () => ({
                where: (_f: string, _op: string, cands: string[]) => ({
                  limit: () => ({
                    get: async () => {
                      const matched = (itemsMap[whId] || []).filter((it) => cands.includes(it.sku_code));
                      return { docs: matched.map((it) => ({ id: it.id, data: () => ({ ...it }) })) };
                    },
                  }),
                }),
              }),
            }),
          };
        },
      }),
    }),
  } as any;
}

const adminUser: BranchUser = { role: 'admin' };
const branchUser: BranchUser = { role: 'staff', branch_uid: 'BR-1', allowed_branch_uids: ['BR-1'] };

describe('resolveScan', () => {
  it('단일 창고 정확히 1건 일치 시 FOUND 반환', async () => {
    const db = createMockDb({
      warehouses: [{ id: 'WH-1', list_name: '본사창고' }],
      itemsByWh: { 'WH-1': [{ id: 'I-1', sku_code: 'SKU-001', item_name: '상품A', quantity: 10, unit: 'EA' }] },
    });
    const res = await resolveScan(db, 'COMP1', adminUser, { code: 'SKU-001' });
    expect(res.status).toBe('FOUND');
    expect(res.items).toHaveLength(1);
    expect(res.items[0]).toMatchObject({ id: 'I-1', listId: 'WH-1', listName: '본사창고', sku_code: 'SKU-001', quantity: 10, unit: 'EA' });
  });

  it('다중 창고 또는 동일 창고 다수 일치 시 AMBIGUOUS 반환', async () => {
    const db = createMockDb({
      warehouses: [{ id: 'WH-1', list_name: '창고1' }, { id: 'WH-2', list_name: '창고2' }],
      itemsByWh: {
        'WH-1': [{ id: 'I-1', sku_code: 'SKU-DUP', item_name: '품목1', quantity: 5 }],
        'WH-2': [{ id: 'I-2', sku_code: 'SKU-DUP', item_name: '품목2', quantity: 3 }],
      },
    });
    const res = await resolveScan(db, 'COMP1', adminUser, { code: 'SKU-DUP' });
    expect(res.status).toBe('AMBIGUOUS');
    expect(res.items).toHaveLength(2);
  });

  it('일치 항목 없거나 삭제 품목만 존재 시 NOT_FOUND 반환', async () => {
    const db = createMockDb({
      warehouses: [{ id: 'WH-1', list_name: '창고1' }],
      itemsByWh: { 'WH-1': [{ id: 'I-DEL', sku_code: 'SKU-DEL', is_deleted: true }] },
    });
    const res = await resolveScan(db, 'COMP1', adminUser, { code: 'SKU-DEL' });
    expect(res.status).toBe('NOT_FOUND');
    expect(res.items).toHaveLength(0);
  });

  it('유효 GTIN 및 체크디지트 오류 GTIN 식별 검증', async () => {
    const db = createMockDb({
      warehouses: [{ id: 'WH-1', list_name: '창고1' }],
      itemsByWh: { 'WH-1': [{ id: 'I-GTIN', sku_code: '8801234567891', quantity: 1 }] },
    });
    // 끝자리 1은 틀린 체크디지트(원래 0) -> gtinValid: false 지만 조회는 수행
    const invalidGtinRes = await resolveScan(db, 'COMP1', adminUser, { code: '8801234567891' });
    expect(invalidGtinRes.gtinValid).toBe(false);
    expect(invalidGtinRes.status).toBe('FOUND');

    const validGtinRes = await resolveScan(db, 'COMP1', adminUser, { code: '8801234567893' });
    expect(validGtinRes.gtinValid).toBe(true);

    const nonGtinRes = await resolveScan(db, 'COMP1', adminUser, { code: 'SKU-NORMAL' });
    expect(nonGtinRes.gtinValid).toBeUndefined();
  });

  it('GS1 AI 파싱 검증 (gtin, lot, serial)', async () => {
    const db = createMockDb({
      warehouses: [{ id: 'WH-1', list_name: '창고1' }],
      itemsByWh: { 'WH-1': [{ id: 'I-1', sku_code: '08801234567893', quantity: 10 }] },
    });
    const res = await resolveScan(db, 'COMP1', adminUser, { code: '(01)08801234567893(10)LOT99' });
    expect(res.parsed.gtin).toBe('08801234567893');
    expect(res.parsed.lot).toBe('LOT99');
    expect(res.status).toBe('FOUND');
  });

  it('지점 격리 활성화 시 타 지점 창고 조회 배제', async () => {
    const db = createMockDb({
      isolation: true,
      warehouses: [
        { id: 'WH-ALLOWED', list_name: '내창고', branch_uid: 'BR-1' },
        { id: 'WH-OTHER', list_name: '남창고', branch_uid: 'BR-2' },
      ],
      itemsByWh: {
        'WH-ALLOWED': [{ id: 'I-MY', sku_code: 'SHARED-SKU', quantity: 1 }],
        'WH-OTHER': [{ id: 'I-OTHER', sku_code: 'SHARED-SKU', quantity: 99 }],
      },
    });
    const res = await resolveScan(db, 'COMP1', branchUser, { code: 'SHARED-SKU' });
    expect(res.status).toBe('FOUND');
    expect(res.items).toHaveLength(1);
    expect(res.items[0].listId).toBe('WH-ALLOWED');
  });

  it('listId 지정 시 해당 창고만 조회하며 미존재/삭제/격리창고 시 WarehouseNotFoundError 발생', async () => {
    const db = createMockDb({
      isolation: true,
      warehouses: [
        { id: 'WH-1', list_name: '창고1', branch_uid: 'BR-1' },
        { id: 'WH-DEL', list_name: '삭제창고', branch_uid: 'BR-1', is_deleted: true },
        { id: 'WH-OTHER', list_name: '타지점', branch_uid: 'BR-2' },
      ],
      itemsByWh: { 'WH-1': [{ id: 'I-1', sku_code: 'SKU-WH1', quantity: 2 }] },
    });

    const res = await resolveScan(db, 'COMP1', branchUser, { code: 'SKU-WH1', listId: 'WH-1' });
    expect(res.status).toBe('FOUND');
    expect(res.items[0].listId).toBe('WH-1');

    await expect(resolveScan(db, 'COMP1', branchUser, { code: 'SKU-WH1', listId: 'NON-EXIST' }))
      .rejects.toThrow(WarehouseNotFoundError);
    await expect(resolveScan(db, 'COMP1', branchUser, { code: 'SKU-WH1', listId: 'WH-DEL' }))
      .rejects.toThrow(WarehouseNotFoundError);
    await expect(resolveScan(db, 'COMP1', branchUser, { code: 'SKU-WH1', listId: 'WH-OTHER' }))
      .rejects.toThrow(WarehouseNotFoundError);
  });

  it('비정상 코드(빈값, 65자 초과 등) 시 INVALID 상태 반환', async () => {
    const db = createMockDb({});
    expect((await resolveScan(db, 'COMP1', adminUser, { code: '' })).status).toBe('INVALID');
    expect((await resolveScan(db, 'COMP1', adminUser, { code: 'A'.repeat(65) })).status).toBe('INVALID');
  });
});
