import { describe, it, expect } from 'vitest';
import {
  parseBillAmount,
  matchParcelBill,
  decideBillRow,
  type BillRow,
  type LedgerEntry,
} from './freightMatch';

describe('freightMatch', () => {
  describe('parseBillAmount', () => {
    it('금액 유효/무효 케이스를 올바르게 처리한다', () => {
      expect(parseBillAmount(0)).toBe(0);
      expect(parseBillAmount(100000000)).toBe(100000000);
      expect(parseBillAmount('1,234,000원')).toBe(1234000);
      expect(parseBillAmount(' 5000 ')).toBe(5000);
      expect(parseBillAmount('5,000')).toBe(5000);

      expect(parseBillAmount(1234.5)).toBeNull();
      expect(parseBillAmount('1,234.50')).toBeNull();
      expect(parseBillAmount(-1)).toBeNull();
      expect(parseBillAmount(1000000000)).toBeNull();
      expect(parseBillAmount('')).toBeNull();
      expect(parseBillAmount('abc')).toBeNull();
      expect(parseBillAmount(NaN)).toBeNull();
      expect(parseBillAmount(true)).toBeNull();
      expect(parseBillAmount(false)).toBeNull();
      expect(parseBillAmount(null)).toBeNull();
      expect(parseBillAmount(undefined)).toBeNull();
    });
  });

  describe('decideBillRow', () => {
    it('장부 null, 같음, 다름 ±1 4가지를 정확히 판단한다', () => {
      expect(decideBillRow(null, 5000)).toEqual({
        kind: 'MATCHED',
        amount: 5000,
        billed_amount: 5000,
        confirmed: true,
      });
      expect(decideBillRow(5000, 5000)).toEqual({
        kind: 'MATCHED',
        amount: 5000,
        billed_amount: 5000,
        confirmed: true,
      });
      expect(decideBillRow(5000, 5001)).toEqual({
        kind: 'MISMATCHED',
        amount: 5000,
        billed_amount: 5001,
        confirmed: false,
      });
      expect(decideBillRow(5000, 4999)).toEqual({
        kind: 'MISMATCHED',
        amount: 5000,
        billed_amount: 4999,
        confirmed: false,
      });
    });
  });

  describe('matchParcelBill', () => {
    it('송장 정규화 차이를 맞춰 성공적으로 매칭한다', () => {
      const rows: BillRow[] = [
        { row: 2, trackingRaw: '1234-5678 9012', amountRaw: 3000 },
        { row: 3, trackingRaw: 'ab12345678', amountRaw: 4000 },
      ];
      const ledger: LedgerEntry[] = [
        { shipment_id: 's1', cost_id: 'c1', amount: 3000, tracking_norm: '123456789012' },
        { shipment_id: 's2', cost_id: 'c2', amount: 4000, tracking_norm: 'AB12345678' },
      ];
      const res = matchParcelBill(rows, ledger);
      expect(res.apply).toHaveLength(2);
      expect(res.apply[0]).toEqual({
        row: 2,
        tracking: '1234-5678 9012',
        norm: '123456789012',
        billed: 3000,
        shipment_id: 's1',
        cost_id: 'c1',
      });
      expect(res.apply[1]).toEqual({
        row: 3,
        tracking: 'ab12345678',
        norm: 'AB12345678',
        billed: 4000,
        shipment_id: 's2',
        cost_id: 'c2',
      });
      expect(res.unmatched).toHaveLength(0);
    });

    it('청구서 중복 송장은 2줄 또는 3줄 모두 DUPLICATE 처리된다', () => {
      const rows: BillRow[] = [
        { row: 2, trackingRaw: '1234567890', amountRaw: 3000 },
        { row: 4, trackingRaw: '1234-5678-90', amountRaw: 3000 },
        { row: 6, trackingRaw: ' 1234 5678 90 ', amountRaw: 3000 },
      ];
      const ledger: LedgerEntry[] = [
        { shipment_id: 's1', cost_id: 'c1', amount: 3000, tracking_norm: '1234567890' },
      ];
      const res = matchParcelBill(rows, ledger);
      expect(res.apply).toHaveLength(0);
      expect(res.unmatched).toHaveLength(3);
      expect(res.unmatched.map(u => u.reason)).toEqual(['DUPLICATE', 'DUPLICATE', 'DUPLICATE']);
    });

    it('장부 중복 송장 및 미존재 송장을 처리한다', () => {
      const rows: BillRow[] = [
        { row: 2, trackingRaw: '1111222233', amountRaw: 3000 },
        { row: 3, trackingRaw: '9999888877', amountRaw: 3000 },
      ];
      const ledger: LedgerEntry[] = [
        { shipment_id: 's1', cost_id: 'c1', amount: 3000, tracking_norm: '1111222233' },
        { shipment_id: 's2', cost_id: 'c2', amount: 3000, tracking_norm: '1111222233' },
      ];
      const res = matchParcelBill(rows, ledger);
      expect(res.apply).toHaveLength(0);
      expect(res.unmatched[0].reason).toBe('LEDGER_DUPLICATE');
      expect(res.unmatched[1].reason).toBe('NOT_FOUND');
    });

    it('송장 오류(7자, 21자, 빈칸, null, boolean)는 BAD_TRACKING 처리된다', () => {
      const rows: BillRow[] = [
        { row: 1, trackingRaw: '1234567', amountRaw: 3000 },
        { row: 2, trackingRaw: '123456789012345678901', amountRaw: 3000 },
        { row: 3, trackingRaw: '   ', amountRaw: 3000 },
        { row: 4, trackingRaw: null, amountRaw: 3000 },
        { row: 5, trackingRaw: true, amountRaw: 3000 },
      ];
      const res = matchParcelBill(rows, []);
      expect(res.unmatched.map(u => u.reason)).toEqual([
        'BAD_TRACKING',
        'BAD_TRACKING',
        'BAD_TRACKING',
        'BAD_TRACKING',
        'BAD_TRACKING',
      ]);
    });

    it('판정 순서를 준수한다 (BAD_TRACKING > DUPLICATE > BAD_AMOUNT)', () => {
      const rows: BillRow[] = [
        { row: 1, trackingRaw: 'bad', amountRaw: 'bad' },
        { row: 2, trackingRaw: '1234567890', amountRaw: 'bad' },
        { row: 3, trackingRaw: '1234567890', amountRaw: 'bad' },
      ];
      const res = matchParcelBill(rows, []);
      expect(res.unmatched[0].reason).toBe('BAD_TRACKING');
      expect(res.unmatched[1].reason).toBe('DUPLICATE');
      expect(res.unmatched[2].reason).toBe('DUPLICATE');
    });

    it('빈 입력 및 입력 불변/정렬을 검증한다', () => {
      const rows: BillRow[] = [
        { row: 5, trackingRaw: '9876543210', amountRaw: 2000 },
        { row: 2, trackingRaw: '1234567890', amountRaw: 1000 },
      ];
      const ledger: LedgerEntry[] = [
        { shipment_id: 's1', cost_id: 'c1', amount: 1000, tracking_norm: '1234567890' },
        { shipment_id: 's2', cost_id: 'c2', amount: 2000, tracking_norm: '9876543210' },
      ];
      const rowsCopy = JSON.parse(JSON.stringify(rows));
      const res = matchParcelBill(rows, ledger);
      expect(rows).toEqual(rowsCopy);
      expect(res.apply.map(a => a.row)).toEqual([2, 5]);

      const emptyRes = matchParcelBill([], []);
      expect(emptyRes.apply).toEqual([]);
      expect(emptyRes.unmatched).toEqual([]);
    });
  });
});
