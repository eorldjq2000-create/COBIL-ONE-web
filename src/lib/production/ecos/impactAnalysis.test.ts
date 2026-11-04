import { describe, expect, it } from 'vitest';
import { calculateEcoImpact } from './impactAnalysis';

describe('calculateEcoImpact', () => {
  it('returns empty impact when there are no items or no match', () => {
    const res = calculateEcoImpact({
      itemIds: ['MAT-UNKNOWN'],
      boms: [],
      productionOrders: [],
      inventoryStocks: [],
      purchaseOrders: [],
    });

    expect(res.summary).toEqual({
      openOrderCount: 0,
      totalStockQty: 0,
      openPoCount: 0,
      affectedParentCount: 0,
    });
    expect(res.open_orders).toEqual([]);
    expect(res.stock_qty).toBe(0);
    expect(res.open_pos).toEqual([]);
    expect(res.affected_parents).toEqual([]);
  });

  it('detects affected parent BOMs, open orders, stock, and open POs', () => {
    const res = calculateEcoImpact({
      itemIds: ['MAT-BOLT-01', '브래킷A'],
      targetBomId: 'BOM-BRACKET-01',
      boms: [
        {
          id: 'BOM-BRACKET-01',
          product_name: '브래킷A',
          current_rev: 'B',
          materials: [{ name: '철판', sku_code: 'MAT-STEEL-01', qty: 1 }],
        },
        {
          id: 'BOM-PARENT-MODULE',
          product_name: '상위 조립 모듈',
          current_rev: 'A',
          materials: [
            { name: '브래킷A', sku_code: 'MAT-BRACKET', qty: 2 },
            { name: '볼트', sku_code: 'MAT-BOLT-01', qty: 4 },
          ],
        },
      ],
      productionOrders: [
        {
          id: 'ORD-01',
          order_no: 'PO-2026-001',
          product_name: '브래킷A',
          quantity: 100,
          status: 'IN_PROGRESS',
          bom_rev: 'B',
        },
        {
          id: 'ORD-02',
          order_no: 'PO-2026-002',
          product_name: '완제품 X',
          quantity: 50,
          status: 'PLANNED',
          materials: [{ name: 'MAT-BOLT-01', qty: 200 }],
        },
        {
          id: 'ORD-03',
          product_name: '브래킷A',
          quantity: 20,
          status: 'COMPLETED', // terminal status should be ignored
        },
      ],
      inventoryStocks: [
        {
          item_id: 'MAT-BOLT-01',
          product_name: 'M4 볼트',
          stock_qty: 120,
          warehouse_name: '자재창고',
        },
        {
          product_name: '브래킷A',
          stock_qty: 30,
          warehouse_name: '완제품창고',
        },
        {
          item_id: 'OTHER',
          stock_qty: 999,
        },
      ],
      purchaseOrders: [
        {
          id: 'PO-900',
          po_no: 'BUY-2026-0900',
          status: 'ORDERED',
          items: [
            {
              item_id: 'MAT-BOLT-01',
              name: '볼트',
              order_qty: 500,
              received_qty: 200,
            },
          ],
        },
        {
          id: 'PO-901',
          status: 'COMPLETED', // terminal
          items: [{ item_id: 'MAT-BOLT-01', order_qty: 100, received_qty: 100 }],
        },
      ],
    });

    // Parent assembly BOM-PARENT-MODULE should be detected (BOM-BRACKET-01 excluded as targetBomId)
    expect(res.affected_parents).toHaveLength(1);
    expect(res.affected_parents?.[0].bomId).toBe('BOM-PARENT-MODULE');

    // 2 active production orders (ORD-01 and ORD-02)
    expect(res.open_orders).toHaveLength(2);
    expect(res.open_orders.map((o) => o.orderId)).toEqual(['ORD-01', 'ORD-02']);

    // Total stock: 120 + 30 = 150
    expect(res.stock_qty).toBe(150);
    expect(res.stock_details).toHaveLength(2);

    // Open PO: 500 - 200 = 300 remaining
    expect(res.open_pos).toHaveLength(1);
    expect(res.open_pos[0].remainingQty).toBe(300);

    expect(res.summary).toEqual({
      openOrderCount: 2,
      totalStockQty: 150,
      openPoCount: 1,
      affectedParentCount: 1,
    });
  });
});
