import { describe, it, expect, vi } from 'vitest';
import { getItemRefFromLot, adjustQcHoldInTx } from './qcHoldSync';
import { FieldValue } from 'firebase-admin/firestore';

describe('qcHoldSync', () => {
  describe('getItemRefFromLot (옛 LOT 무시 및 호환)', () => {
    const mockCompanyRef = {
      collection: vi.fn((colName: string) => ({
        doc: vi.fn((docId: string) => ({
          collection: vi.fn((subColName: string) => ({
            doc: vi.fn((subDocId: string) => ({
              path: `Companies/comp1/${colName}/${docId}/${subColName}/${subDocId}`,
            })),
          })),
        })),
      })),
    } as unknown as FirebaseFirestore.DocumentReference;

    it('returns DocumentReference when inventory_item_id and inventory_list_id exist', () => {
      const ref = getItemRefFromLot(mockCompanyRef, {
        inventory_item_id: 'item123',
        inventory_list_id: 'wh1',
      });
      expect(ref).not.toBeNull();
      expect((ref as unknown as { path: string }).path).toBe(
        'Companies/comp1/Lists/wh1/Items/item123'
      );
    });

    it('returns null for old LOT missing inventory_item_id', () => {
      const ref = getItemRefFromLot(mockCompanyRef, {
        inventory_list_id: 'wh1',
      });
      expect(ref).toBeNull();
    });

    it('returns null for old LOT missing inventory_list_id', () => {
      const ref = getItemRefFromLot(mockCompanyRef, {
        inventory_item_id: 'item123',
      });
      expect(ref).toBeNull();
    });

    it('returns null for null or empty lotData', () => {
      expect(getItemRefFromLot(mockCompanyRef, null)).toBeNull();
      expect(getItemRefFromLot(mockCompanyRef, undefined)).toBeNull();
      expect(getItemRefFromLot(mockCompanyRef, {})).toBeNull();
    });
  });

  describe('adjustQcHoldInTx (음수 clamp)', () => {
    it('does nothing and returns 0 when itemRef is null or undefined (옛 LOT)', () => {
      const mockTx = { set: vi.fn() } as unknown as FirebaseFirestore.Transaction;
      const res = adjustQcHoldInTx(mockTx, null, 5, 0);
      expect(res).toBe(0);
      expect(mockTx.set).not.toHaveBeenCalled();
    });

    it('increments qc_hold_qty when delta is positive', () => {
      const mockTx = { set: vi.fn() } as unknown as FirebaseFirestore.Transaction;
      const mockRef = { id: 'item1' } as unknown as FirebaseFirestore.DocumentReference;
      const res = adjustQcHoldInTx(mockTx, mockRef, 5, 0);
      expect(res).toBe(5);
      expect(mockTx.set).toHaveBeenCalledTimes(1);
    });

    it('decrements qc_hold_qty when delta is negative and currentHold is sufficient', () => {
      const mockTx = { set: vi.fn() } as unknown as FirebaseFirestore.Transaction;
      const mockRef = { id: 'item1' } as unknown as FirebaseFirestore.DocumentReference;
      const res = adjustQcHoldInTx(mockTx, mockRef, -3, 5);
      expect(res).toBe(-3);
      expect(mockTx.set).toHaveBeenCalledTimes(1);
    });

    it('clamps negative delta so qc_hold_qty does not become negative', () => {
      const mockTx = { set: vi.fn() } as unknown as FirebaseFirestore.Transaction;
      const mockRef = { id: 'item1' } as unknown as FirebaseFirestore.DocumentReference;
      // currentHold is 2, delta is -5 => clamped to -2
      const res = adjustQcHoldInTx(mockTx, mockRef, -5, 2);
      expect(res).toBe(-2);
      expect(mockTx.set).toHaveBeenCalledTimes(1);
    });

    it('does not call set and returns 0 if currentHold is 0 and delta is negative', () => {
      const mockTx = { set: vi.fn() } as unknown as FirebaseFirestore.Transaction;
      const mockRef = { id: 'item1' } as unknown as FirebaseFirestore.DocumentReference;
      const res = adjustQcHoldInTx(mockTx, mockRef, -4, 0);
      expect(res).toBe(0);
      expect(mockTx.set).not.toHaveBeenCalled();
    });
  });
});
