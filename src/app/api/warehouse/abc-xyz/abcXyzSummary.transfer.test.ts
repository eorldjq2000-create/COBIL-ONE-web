import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  txDocs: [] as any[],
  prices: {} as Record<string, number>,
}));

vi.mock('@/lib/firebaseAdmin', () => ({
  adminDb: {
    collection: (col: string) => ({
      doc: (company_code: string) => ({
        collection: (subCol: string) => {
          if (subCol === 'Inventory_Transactions') {
            return {
              where: () => ({
                limit: () => ({
                  get: async () => ({
                    docs: mocks.txDocs.map((data, idx) => ({ id: `tx-${idx}`, data: () => data })),
                  }),
                }),
              }),
            };
          }
          if (subCol === 'Lists') {
            return {
              doc: (_listId: string) => ({
                collection: () => ({
                  doc: (itemId: string) => ({
                    get: async () => ({
                      data: () => ({ price: mocks.prices[itemId] ?? 1000 }),
                    }),
                  }),
                }),
              }),
            };
          }
          return {};
        },
      }),
    }),
  },
}));

import { getAbcXyzSummary } from './abcXyzSummary';

describe('abcXyzSummary transfer filtering (STK5)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.txDocs = [];
    mocks.prices = {};
  });

  it('1. 판매 OUT 10 + 지점이동 OUT 50 → 수요 10', async () => {
    const now = new Date();
    mocks.prices['item-sale'] = 1000;
    mocks.txDocs = [
      {
        type: 'OUT',
        item_id: 'item-sale',
        item_name: '일반판매품목',
        sku_code: 'SKU-SALE',
        list_id: 'wh-1',
        quantity: 10,
        created_at: now,
      },
      {
        type: 'OUT',
        sub_type: '지점이동',
        item_id: 'item-sale',
        item_name: '일반판매품목',
        sku_code: 'SKU-SALE',
        list_id: 'wh-1',
        quantity: 50,
        created_at: now,
      },
    ];

    const res = await getAbcXyzSummary('COMP-A');
    expect(res.items).toHaveLength(1);
    const item = res.items[0];
    expect(item.itemCode).toBe('SKU-SALE');
    // totalAnnualValue = 10 * 1000 = 10000 (지점이동 50개 제외됨)
    expect(item.totalAnnualValue).toBe(10000);
  });

  it('2. 옛 BRANCH_TRANSFER_OUT memo 도 제외', async () => {
    const now = new Date();
    mocks.prices['item-legacy'] = 2000;
    mocks.txDocs = [
      {
        type: 'OUT',
        item_id: 'item-legacy',
        item_name: '옛이동품목',
        sku_code: 'SKU-LEGACY',
        list_id: 'wh-1',
        quantity: 12,
        created_at: now,
      },
      {
        type: 'OUT',
        memo: 'BRANCH_TRANSFER_OUT',
        item_id: 'item-legacy',
        item_name: '옛이동품목',
        sku_code: 'SKU-LEGACY',
        list_id: 'wh-1',
        quantity: 30,
        created_at: now,
      },
    ];

    const res = await getAbcXyzSummary('COMP-A');
    expect(res.items).toHaveLength(1);
    const item = res.items[0];
    expect(item.itemCode).toBe('SKU-LEGACY');
    // totalAnnualValue = 12 * 2000 = 24000 (옛 BRANCH_TRANSFER_OUT memo 30개 제외됨)
    expect(item.totalAnnualValue).toBe(24000);
  });

  it('3. 실사 OUT 은 지금처럼 포함', async () => {
    const now = new Date();
    mocks.prices['item-audit'] = 500;
    mocks.txDocs = [
      {
        type: 'OUT',
        reason_code: 'AUDIT_DIFF',
        memo: '재고 실사 반영',
        item_id: 'item-audit',
        item_name: '실사조정품목',
        sku_code: 'SKU-AUDIT',
        list_id: 'wh-1',
        quantity: 7,
        created_at: now,
      },
    ];

    const res = await getAbcXyzSummary('COMP-A');
    expect(res.items).toHaveLength(1);
    const item = res.items[0];
    expect(item.itemCode).toBe('SKU-AUDIT');
    // 실사 OUT 7개는 그대로 수요에 포함되어 7 * 500 = 3500
    expect(item.totalAnnualValue).toBe(3500);
  });
});
