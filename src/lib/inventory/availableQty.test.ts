import { describe, it, expect } from 'vitest';
import { availableOf, assertAvailable, QcHoldInsufficientError } from './availableQty';

describe('availableQty', () => {
  describe('availableOf', () => {
    it('returns quantity - qc_hold_qty when both are provided', () => {
      expect(availableOf({ quantity: 10, qc_hold_qty: 4 })).toBe(6);
    });

    it('treats missing qc_hold_qty as 0 (필드 없음=0)', () => {
      expect(availableOf({ quantity: 10 })).toBe(10);
      expect(availableOf({ quantity: 10, qc_hold_qty: undefined })).toBe(10);
      expect(availableOf({ quantity: 10, qc_hold_qty: null })).toBe(10);
    });

    it('treats missing quantity as 0', () => {
      expect(availableOf({ qc_hold_qty: 4 })).toBe(-4);
      expect(availableOf({})).toBe(0);
      expect(availableOf(null)).toBe(0);
      expect(availableOf(undefined)).toBe(0);
    });

    it('handles negative or zero quantities correctly at boundaries', () => {
      expect(availableOf({ quantity: 0, qc_hold_qty: 0 })).toBe(0);
      expect(availableOf({ quantity: 5, qc_hold_qty: 5 })).toBe(0);
    });
  });

  describe('assertAvailable', () => {
    it('passes when requested quantity is equal to available', () => {
      expect(() => assertAvailable({ quantity: 10, qc_hold_qty: 4 }, 6)).not.toThrow();
    });

    it('passes when requested quantity is less than available', () => {
      expect(() => assertAvailable({ quantity: 10, qc_hold_qty: 4 }, 5)).not.toThrow();
    });

    it('throws QcHoldInsufficientError with 409 and code when available < requested', () => {
      let thrown: unknown = null;
      try {
        assertAvailable({ quantity: 10, qc_hold_qty: 4 }, 7, '품목A');
      } catch (err) {
        thrown = err;
      }
      expect(thrown).toBeInstanceOf(QcHoldInsufficientError);
      const err = thrown as QcHoldInsufficientError;
      expect(err.status).toBe(409);
      expect(err.statusCode).toBe(409);
      expect(err.code).toBe('QC_HOLD_INSUFFICIENT');
      expect(err.message).toContain('검사 보류 4개 제외 가용 6개');
      expect(err.message).toContain('[품목A]');
    });

    it('handles missing qc_hold_qty (필드 없음=0) on boundary', () => {
      expect(() => assertAvailable({ quantity: 10 }, 10)).not.toThrow();
      expect(() => assertAvailable({ quantity: 10 }, 11)).toThrow(QcHoldInsufficientError);
    });
  });
});
