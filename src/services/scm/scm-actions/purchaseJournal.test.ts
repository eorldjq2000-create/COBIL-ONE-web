import { describe, expect, it, vi } from 'vitest';
import { preparePurchaseJournal, recordPurchaseJournal } from './purchaseJournal';

describe('purchaseJournal', () => {
  describe('preparePurchaseJournal', () => {
    it('returns lines and total for PO items with prices', () => {
      const poItemsSnap = {
        empty: false,
        docs: [
          { id: 'ITM-1', data: () => ({ item_id: 'ITM-1', item_name: '상품A', unit_price: 1000 }) },
          { id: 'ITM-2', data: () => ({ item_id: 'ITM-2', item_name: '상품B', price: 2500 }) },
        ],
      };
      const result = preparePurchaseJournal({
        poItemsSnap,
        poData: {},
        items: [
          { item_id: 'ITM-1', good_qty: 3 },
          { item_id: 'ITM-2', good_qty: 2 },
        ],
      });

      expect('lines' in result).toBe(true);
      if ('lines' in result) {
        expect(result.lines).toHaveLength(2);
        expect(result.lines[0]).toEqual({
          item_id: 'ITM-1',
          item_name: '상품A',
          qty: 3,
          unit_price: 1000,
          amount: 3000,
        });
        expect(result.lines[1]).toEqual({
          item_id: 'ITM-2',
          item_name: '상품B',
          qty: 2,
          unit_price: 2500,
          amount: 5000,
        });
        expect(result.total).toBe(8000);
      }
    });

    it('returns NO_UNIT_PRICE if any item is missing unit price', () => {
      const poItemsSnap = {
        empty: false,
        docs: [
          { id: 'ITM-1', data: () => ({ item_id: 'ITM-1', item_name: '상품A', unit_price: 1000 }) },
          { id: 'ITM-2', data: () => ({ item_id: 'ITM-2', item_name: '상품B' }) }, // no price
        ],
      };
      const result = preparePurchaseJournal({
        poItemsSnap,
        poData: {},
        items: [
          { item_id: 'ITM-1', good_qty: 2 },
          { item_id: 'ITM-2', good_qty: 1 },
        ],
      });

      expect(result).toEqual({
        skipped: 'NO_UNIT_PRICE',
        missing: ['ITM-2'],
      });
    });

    it('returns NO_GOOD_QTY when good_qty is 0 for all items', () => {
      const poItemsSnap = {
        empty: false,
        docs: [
          { id: 'ITM-1', data: () => ({ item_id: 'ITM-1', item_name: '상품A', unit_price: 1000 }) },
        ],
      };
      const result = preparePurchaseJournal({
        poItemsSnap,
        poData: {},
        items: [
          { item_id: 'ITM-1', good_qty: 0 },
        ],
      });

      expect(result).toEqual({
        skipped: 'NO_GOOD_QTY',
      });
    });

    it('excludes items with good_qty 0 and processes only positive good_qty items', () => {
      const poItemsSnap = {
        empty: false,
        docs: [
          { id: 'ITM-1', data: () => ({ item_id: 'ITM-1', item_name: '상품A', unit_price: 1000 }) },
          { id: 'ITM-2', data: () => ({ item_id: 'ITM-2', item_name: '상품B' }) }, // no price, but good_qty 0
        ],
      };
      const result = preparePurchaseJournal({
        poItemsSnap,
        poData: {},
        items: [
          { item_id: 'ITM-1', good_qty: 5 },
          { item_id: 'ITM-2', good_qty: 0 },
        ],
      });

      expect('lines' in result).toBe(true);
      if ('lines' in result) {
        expect(result.lines).toHaveLength(1);
        expect(result.total).toBe(5000);
      }
    });

    it('소수 단가 금액 계산 시 Math.round 로 반올림한다', () => {
      const poItemsSnap = {
        empty: false,
        docs: [
          { id: 'ITM-1', data: () => ({ item_id: 'ITM-1', item_name: '상품A', unit_price: 1000.6 }) },
        ],
      };
      const result = preparePurchaseJournal({
        poItemsSnap,
        poData: {},
        items: [{ item_id: 'ITM-1', good_qty: 3 }],
      });

      expect('lines' in result).toBe(true);
      if ('lines' in result) {
        expect(result.lines[0].amount).toBe(3002);
        expect(result.total).toBe(3002);
      }
    });
  });

  describe('recordPurchaseJournal', () => {
    it('creates balanced journal entry with source PURCHASE and status', () => {
      const tx = { set: vi.fn() };
      const ref = { id: 'JE-101' };

      recordPurchaseJournal(ref, tx, {
        uid: 'user-1',
        poId: 'PO-202',
        inboundId: 'INB-303',
        total: 10000,
        status: 'POSTED',
        supplierId: 'SUPP-99',
      });

      expect(tx.set).toHaveBeenCalledTimes(1);
      const callArgs = tx.set.mock.calls[0];
      expect(callArgs[0]).toBe(ref);
      const data = callArgs[1];
      expect(data.type).toBe('MANUAL');
      expect(data.source).toBe('PURCHASE');
      expect(data.source_doc_id).toBe('PO-202');
      expect(data.inbound_id).toBe('INB-303');
      expect(data.supplier_id).toBe('SUPP-99');
      expect(data.status).toBe('POSTED');
      expect(data.total_amount).toBe(10000);
      expect(data.lines).toHaveLength(2);
      expect(data.lines[0]).toEqual({
        account_code: '146',
        account_name: '상품',
        debit: 10000,
        credit: 0,
        memo: '[매입] 발주 PO-202 상품',
      });
      expect(data.lines[1]).toEqual({
        account_code: '251',
        account_name: '외상매입금',
        debit: 0,
        credit: 10000,
        memo: '[매입] 발주 PO-202 외상매입금',
      });
    });

    it('omits supplier_id when not provided', () => {
      const tx = { set: vi.fn() };
      const ref = { id: 'JE-102' };

      recordPurchaseJournal(ref, tx, {
        uid: 'user-2',
        poId: 'PO-203',
        inboundId: 'INB-304',
        total: 5000,
        status: 'DRAFT',
      });

      expect(tx.set).toHaveBeenCalledTimes(1);
      const data = tx.set.mock.calls[0][1];
      expect(data.supplier_id).toBeUndefined();
      expect(data.status).toBe('DRAFT');
    });
  });
});
