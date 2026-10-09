import { describe, it, expect, vi } from 'vitest';
import { readLotOutCtx, lotPlanFromBody, lotHashPart, assertLotsAllowed } from './wireLotOut';

describe('wireLotOut', () => {
  describe('readLotOutCtx', () => {
    it('비LOT 품목 → ctx undefined·tx.get 0회', async () => {
      const tx = { get: vi.fn() };
      const db = { collection: vi.fn() };
      const nonLotItem = { id: 'it-1', quantity: 10, lot_tracked: false, is_food: false };

      const res = await readLotOutCtx(tx, db, 'COMP-A', 'list-1', 'it-1', nonLotItem);
      expect(res).toBeUndefined();
      expect(tx.get).not.toHaveBeenCalled();
    });

    it('LOT 품목 → readLotGuardCtxInTx 1회 실행 및 결과 반환', async () => {
      const mockDocs = [
        { id: 'lot-1', data: () => ({ lot_scheme: 'V2', is_open: true, lot_remaining_qty: 10 }) },
      ];
      const tx = { get: vi.fn().mockResolvedValue({ docs: mockDocs }) };
      const queryObj = {
        where: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
      };
      const db = {
        collection: vi.fn().mockReturnValue({
          doc: vi.fn().mockReturnValue({
            collection: vi.fn().mockReturnValue(queryObj),
          }),
        }),
      };
      const lotItem = { id: 'it-2', quantity: 10, lot_tracked: true };

      const res = await readLotOutCtx(tx, db, 'COMP-A', 'list-1', 'it-2', lotItem);
      expect(res).toBeDefined();
      expect(res?.lots).toHaveLength(1);
      expect(res?.lots[0].id).toBe('lot-1');
      expect(tx.get).toHaveBeenCalledTimes(1);
    });
  });

  describe('lotPlanFromBody', () => {
    it('lots 없음 → plan undefined', () => {
      expect(lotPlanFromBody(undefined)).toBeUndefined();
      expect(lotPlanFromBody(null)).toBeUndefined();
      expect(lotPlanFromBody([])).toBeUndefined();
    });

    it('정상 lots 배열 → plan 생성', () => {
      const res = lotPlanFromBody([{ lot_id: 'LOT-1', qty: 5 }]);
      expect(res).toEqual({
        consumes: [{ lot_id: 'LOT-1', qty: 5 }],
        unassigned_qty: 0,
      });
    });

    it('lot_unassigned_qty 키 포함 시 → 400 에러 throw', () => {
      expect(() => lotPlanFromBody({ lot_unassigned_qty: 5 })).toThrow();
      expect(() => lotPlanFromBody([{ lot_id: 'LOT-1', qty: 5, lot_unassigned_qty: 1 }])).toThrow();
      expect(() => lotPlanFromBody(undefined, { lot_unassigned_qty: 0 })).toThrow();
      expect(() => lotPlanFromBody([{ lot_id: 'LOT-1', qty: 5 }], { lot_unassigned_qty: 2 })).toThrow();
    });
  });

  describe('lotHashPart', () => {
    it('LOT 입력 없을 때 빈 문자열 반환', () => {
      expect(lotHashPart(undefined)).toBe('');
      expect(lotHashPart(null)).toBe('');
      expect(lotHashPart([])).toBe('');
    });

    it('LOT 입력 있을 때 정규화된 비어있지 않은 문자열 반환 (순서 무관 결정론적)', () => {
      const hash1 = lotHashPart([{ lot_id: 'LOT-B', qty: 2 }, { lot_id: 'LOT-A', qty: 3 }]);
      const hash2 = lotHashPart([{ lot_id: 'LOT-A', qty: 3 }, { lot_id: 'LOT-B', qty: 2 }]);
      expect(hash1).not.toBe('');
      expect(hash1).toBe(hash2);
      expect(hash1).toBe(JSON.stringify([{ lot_id: 'LOT-A', qty: 3 }, { lot_id: 'LOT-B', qty: 2 }]));
    });
  });

  describe('assertLotsAllowed', () => {
    const nonLotItem = { id: 'it-1', quantity: 10, lot_tracked: false, is_food: false };
    const lotItem = { id: 'it-2', quantity: 10, lot_tracked: true };

    it('비LOT 품목 + lots 없음(undefined/null/[]) → 예외 없음', () => {
      expect(() => assertLotsAllowed(nonLotItem, undefined)).not.toThrow();
      expect(() => assertLotsAllowed(nonLotItem, null)).not.toThrow();
      expect(() => assertLotsAllowed(nonLotItem, [])).not.toThrow();
    });

    it('비LOT 품목 + lots 있음 → 400 LOT_NOT_TRACKED 예외 throw', () => {
      expect(() => assertLotsAllowed(nonLotItem, [{ lot_id: 'lot-1', qty: 3 }])).toThrowError(
        expect.objectContaining({ code: 'LOT_NOT_TRACKED', status: 400 })
      );
    });

    it('LOT 품목 + lots 있음/없음 → 예외 없음', () => {
      expect(() => assertLotsAllowed(lotItem, [{ lot_id: 'lot-1', qty: 3 }])).not.toThrow();
      expect(() => assertLotsAllowed(lotItem, undefined)).not.toThrow();
    });
  });
});

