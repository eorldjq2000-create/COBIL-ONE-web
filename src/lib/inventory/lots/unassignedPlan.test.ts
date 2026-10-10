import { describe, it, expect } from 'vitest';
import { normalizePicks, allocateToShipmentItems } from './unassignedPlan';

describe('unassignedPlan', () => {
  describe('normalizePicks', () => {
    it('유효한 picks 정규화 성공', () => {
      const res = normalizePicks([
        { lot_id: 'LOT_1', qty: 5 },
        { lot_id: 'LOT_2', qty: 10 },
      ]);
      expect(res).toEqual([
        { lot_id: 'LOT_1', qty: 5 },
        { lot_id: 'LOT_2', qty: 10 },
      ]);
    });

    it('경계값: 20개 OK, 21개 400 에러', () => {
      const twenty = Array.from({ length: 20 }, (_, i) => ({ lot_id: `LOT-${i}`, qty: 1 }));
      expect(normalizePicks(twenty)).toHaveLength(20);

      const twentyOne = Array.from({ length: 21 }, (_, i) => ({ lot_id: `LOT-${i}`, qty: 1 }));
      expect(() => normalizePicks(twentyOne)).toThrow('INVALID_PICKS');
    });

    it('비정상 입력 시 400 에러: 배열 아님 / 길이 0 / qty 0, 1.5, 문자열 / 키 추가', () => {
      expect(() => normalizePicks(null)).toThrow('INVALID_PICKS');
      expect(() => normalizePicks({})).toThrow('INVALID_PICKS');
      expect(() => normalizePicks([])).toThrow('INVALID_PICKS');
      expect(() => normalizePicks([{ lot_id: 'L1', qty: 0 }])).toThrow('INVALID_PICKS');
      expect(() => normalizePicks([{ lot_id: 'L1', qty: 1.5 }])).toThrow('INVALID_PICKS');
      expect(() => normalizePicks([{ lot_id: 'L1', qty: '3' }])).toThrow('INVALID_PICKS');
      expect(() => normalizePicks([{ lot_id: 'L1', qty: 5, extra: true }])).toThrow('INVALID_PICKS');
      expect(() => normalizePicks([{ lot_id: '', qty: 5 }])).toThrow('INVALID_PICKS');
      expect(() => normalizePicks([{ lot_id: 'inv@lid', qty: 5 }])).toThrow('INVALID_PICKS');
    });

    it('중복 LOT ID 시 LOT_DUP_IN_LINE 400 에러', () => {
      expect(() =>
        normalizePicks([
          { lot_id: 'LOT-A', qty: 2 },
          { lot_id: 'LOT-A', qty: 3 },
        ])
      ).toThrow('LOT_DUP_IN_LINE');
    });
  });

  describe('allocateToShipmentItems', () => {
    const invId = 'ITEM-1';
    const whId = 'WH-1';

    it('줄 1개 부분 배정 (2 of 5)', () => {
      const items = [
        { id: 'LINE-1', inventory_item_id: invId, inventory_list_id: whId, lot_unassigned_qty: 5 },
      ];
      const picks = [{ lot_id: 'L1', qty: 2 }];
      const res = allocateToShipmentItems(items, invId, whId, picks);

      expect(res.applied).toBe(2);
      expect(res.items[0].lot_unassigned_qty).toBe(3);
      expect(res.items[0].lots).toEqual([{ lot_id: 'L1', qty: 2 }]);
      // 원본 불변
      expect(items[0].lot_unassigned_qty).toBe(5);
    });

    it('줄 2개에 걸치는 배정 (3 + 2 = 5) 및 대상 아닌 줄 불변', () => {
      const nonTarget = { id: 'LINE-OTHER', inventory_item_id: 'OTHER', lot_unassigned_qty: 10 };
      const items = [
        { id: 'LINE-1', inventory_item_id: invId, inventory_list_id: whId, lot_unassigned_qty: 3 },
        nonTarget,
        { id: 'LINE-2', inventory_item_id: invId, inventory_list_id: whId, lot_unassigned_qty: 4 },
      ];
      const picks = [{ lot_id: 'L1', qty: 5 }];
      const res = allocateToShipmentItems(items, invId, whId, picks);

      expect(res.applied).toBe(5);
      expect(res.items[0].lot_unassigned_qty).toBe(0);
      expect(res.items[0].lots).toEqual([{ lot_id: 'L1', qty: 3 }]);
      expect(res.items[1]).toBe(nonTarget); // 같은 객체 그대로
      expect(res.items[2].lot_unassigned_qty).toBe(2);
      expect(res.items[2].lots).toEqual([{ lot_id: 'L1', qty: 2 }]);
    });

    it('같은 LOT 합산 및 picks가 두 LOT인 경우', () => {
      const items = [
        {
          id: 'LINE-1',
          inventory_item_id: invId,
          inventory_list_id: whId,
          lot_unassigned_qty: 5,
          lots: [{ lot_id: 'L1', qty: 10 }],
        },
      ];
      const picks = [
        { lot_id: 'L1', qty: 3 },
        { lot_id: 'L2', qty: 2 },
      ];
      const res = allocateToShipmentItems(items, invId, whId, picks);

      expect(res.applied).toBe(5);
      expect(res.items[0].lot_unassigned_qty).toBe(0);
      expect(res.items[0].lots).toEqual([
        { lot_id: 'L1', qty: 13 },
        { lot_id: 'L2', qty: 2 },
      ]);
    });

    it('lot_unassigned_qty가 0인 줄은 건너뜀', () => {
      const zeroLine = {
        id: 'LINE-0',
        inventory_item_id: invId,
        inventory_list_id: whId,
        lot_unassigned_qty: 0,
      };
      const validLine = {
        id: 'LINE-1',
        inventory_item_id: invId,
        inventory_list_id: whId,
        lot_unassigned_qty: 4,
      };
      const res = allocateToShipmentItems([zeroLine, validLine], invId, whId, [{ lot_id: 'L1', qty: 4 }]);
      expect(res.applied).toBe(4);
      expect(res.items[0]).toBe(zeroLine);
      expect(res.items[1].lot_unassigned_qty).toBe(0);
    });

    it('applied 부족 시 SHIPMENT_LINE_MISMATCH 409 에러', () => {
      const items = [
        { id: 'LINE-1', inventory_item_id: invId, inventory_list_id: whId, lot_unassigned_qty: 3 },
      ];
      const picks = [{ lot_id: 'L1', qty: 5 }];
      expect(() => allocateToShipmentItems(items, invId, whId, picks)).toThrow('SHIPMENT_LINE_MISMATCH');
    });
  });
});
