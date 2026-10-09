import { describe, it, expect } from 'vitest';
import { checkLotOffConditions } from './lotOffCheck';

describe('lotOffCheck (D17)', () => {
  const baseItem = { id: 'item-1', list_id: 'W1', sku_code: 'SKU-001', quantity: 0, lot_assigned_qty: 0, lot_legacy_open: 0 };

  it('재고 > 0 이면 QUANTITY 이유로 차단', () => {
    const item = { ...baseItem, quantity: 5 };
    const res = checkLotOffConditions([item]);
    expect(res.blocked).toBe(true);
    expect(res.reasons).toEqual([
      { warehouse: 'W1', kind: 'QUANTITY', n: 5 },
    ]);
  });

  it('lot_assigned_qty > 0 이면 LOT_ASSIGNED 이유로 차단', () => {
    const item = { ...baseItem, lot_assigned_qty: 3 };
    const res = checkLotOffConditions([item]);
    expect(res.blocked).toBe(true);
    expect(res.reasons).toEqual([
      { warehouse: 'W1', kind: 'LOT_ASSIGNED', n: 3 },
    ]);
  });

  it('lot_legacy_open > 0 이면 LEGACY_OPEN 이유로 차단', () => {
    const item = { ...baseItem, lot_legacy_open: 2 };
    const res = checkLotOffConditions([item]);
    expect(res.blocked).toBe(true);
    expect(res.reasons).toEqual([
      { warehouse: 'W1', kind: 'LEGACY_OPEN', n: 2 },
    ]);
  });

  it('미해결 OUT_UNASSIGNED 가 있으면 UNRESOLVED_OUT_UNASSIGNED 이유로 차단', () => {
    const movements = [
      { warehouse_id: 'W1', inventory_item_id: 'item-1', type: 'OUT_UNASSIGNED', unresolved: true, open_qty: 4 },
    ];
    const res = checkLotOffConditions([baseItem], movements);
    expect(res.blocked).toBe(true);
    expect(res.reasons).toEqual([
      { warehouse: 'W1', kind: 'UNRESOLVED_OUT_UNASSIGNED', n: 4 },
    ]);
  });

  it('미해결 AUTO_OUT 가 있으면 UNRESOLVED_AUTO_OUT 이유로 차단', () => {
    const movements = [
      { warehouse_id: 'W1', inventory_item_id: 'item-1', type: 'AUTO_OUT', unresolved: true, open_qty: 1 },
    ];
    const res = checkLotOffConditions([baseItem], movements);
    expect(res.blocked).toBe(true);
    expect(res.reasons).toEqual([
      { warehouse: 'W1', kind: 'UNRESOLVED_AUTO_OUT', n: 1 },
    ]);
  });

  it('LOT이 저장된 READY 출하 지시가 있으면 READY_SHIPMENT 이유로 차단', () => {
    const shipments = [
      {
        status: 'READY',
        warehouse_id: 'W1',
        lines: [
          {
            inventory_item_id: 'item-1',
            lots: [{ lot_id: 'L1', qty: 2 }],
          },
        ],
      },
    ];
    const res = checkLotOffConditions([baseItem], [], shipments);
    expect(res.blocked).toBe(true);
    expect(res.reasons).toEqual([
      { warehouse: 'W1', kind: 'READY_SHIPMENT', n: 2 },
    ]);
  });

  it('모든 조건 충족(잔여 재고·LOT·미해결·지시 없음) 시 차단되지 않음', () => {
    const res = checkLotOffConditions([baseItem]);
    expect(res.blocked).toBe(false);
    expect(res.reasons).toEqual([]);
  });
});
