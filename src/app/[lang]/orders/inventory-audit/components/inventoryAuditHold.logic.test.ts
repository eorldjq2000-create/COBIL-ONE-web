import { describe, expect, it } from 'vitest';
import {
  needsHoldInput,
  validateHold,
  holdWarning,
} from './inventoryAuditHold.logic';

describe('inventoryAuditHold.logic', () => {
  describe('needsHoldInput', () => {
    it('returns false for null or undefined item', () => {
      expect(needsHoldInput(null)).toBe(false);
      expect(needsHoldInput(undefined)).toBe(false);
    });

    it('returns false when qc_hold_qty is missing, zero, or negative', () => {
      expect(needsHoldInput({})).toBe(false);
      expect(needsHoldInput({ qc_hold_qty: 0 })).toBe(false);
      expect(needsHoldInput({ qc_hold_qty: -1 })).toBe(false);
      expect(needsHoldInput({ qc_hold_qty: null })).toBe(false);
    });

    it('returns true when qc_hold_qty is strictly positive', () => {
      expect(needsHoldInput({ qc_hold_qty: 1 })).toBe(true);
      expect(needsHoldInput({ qc_hold_qty: 5 })).toBe(true);
    });
  });

  describe('validateHold boundaries', () => {
    it('validates 0 <= hold <= physical for integers', () => {
      expect(validateHold(10, 0)).toBe(true);
      expect(validateHold(10, 5)).toBe(true);
      expect(validateHold(10, 10)).toBe(true);
    });

    it('rejects negative hold', () => {
      expect(validateHold(10, -1)).toBe(false);
    });

    it('rejects hold greater than physical', () => {
      expect(validateHold(5, 6)).toBe(false);
      expect(validateHold(0, 1)).toBe(false);
    });

    it('rejects non-integer hold values', () => {
      expect(validateHold(10, 2.5)).toBe(false);
      expect(validateHold(10, 0.1)).toBe(false);
    });

    it('rejects non-number or invalid physical/hold values', () => {
      expect(validateHold(10, NaN)).toBe(false);
      expect(validateHold(10, null)).toBe(false);
      expect(validateHold(10, undefined)).toBe(false);
      expect(validateHold(10, '5')).toBe(false);
      expect(validateHold(-1, 0)).toBe(false);
    });
  });

  describe('holdWarning', () => {
    it('returns null when hold input is provided', () => {
      expect(holdWarning({ qc_hold_qty: 5 }, 3, 2)).toBeNull();
      expect(holdWarning({ qc_hold_qty: 5 }, 3, 0)).toBeNull();
    });

    it('returns warning key when hold is unentered and physical < currentHold', () => {
      expect(holdWarning({ qc_hold_qty: 5 }, 3)).toBe('보류량이 실사 수량으로 줄어듭니다');
      expect(holdWarning({ qc_hold_qty: 5 }, 3, undefined)).toBe('보류량이 실사 수량으로 줄어듭니다');
      expect(holdWarning({ qc_hold_qty: 5 }, 3, null)).toBe('보류량이 실사 수량으로 줄어듭니다');
    });

    it('returns null when physical >= currentHold', () => {
      expect(holdWarning({ qc_hold_qty: 5 }, 5)).toBeNull();
      expect(holdWarning({ qc_hold_qty: 5 }, 8)).toBeNull();
    });

    it('returns null when item has no hold quantity or is null', () => {
      expect(holdWarning(null, 3)).toBeNull();
      expect(holdWarning({ qc_hold_qty: 0 }, 0)).toBeNull();
    });
  });
});
